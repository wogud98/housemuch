# 화면(정적 파일·지도 타일)은 S3 + CloudFront, API는 같은 CloudFront 주소의 /api/* → 서버(Caddy).
# 화면과 API가 같은 주소라 로그인 쿠키가 "같은 사이트" 쿠키가 된다(브라우저의 제3자 쿠키 차단과 무관). (ADR-0001)

data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "web" {
  bucket = "housemuch-web-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket                  = aws_s3_bucket.web.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# CloudFront만 읽을 수 있게(Origin Access Control). 버킷 자체는 비공개
resource "aws_cloudfront_origin_access_control" "web" {
  name                              = "housemuch-web"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_iam_policy_document" "web_bucket" {
  statement {
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.web.arn}/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.web.arn]
    }
  }
  # 목록 보기 권한: 없는 파일에 S3가 403(권한 없음) 대신 404를 돌려주게(2026-11-26, 아래 custom_error_response 제거와 함께)
  statement {
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.web.arn]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.web.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "web" {
  bucket = aws_s3_bucket.web.id
  policy = data.aws_iam_policy_document.web_bucket.json
}

# 정적 내보내기 주소 맞추기: /privacy → /privacy.html (S3는 확장자 없는 주소를 모른다).
# 없는 화면 주소는 여기서 /404.html로 보낸다(2026-11-26). 예전엔 배포 전체에 "403 → 404 화면" 규칙을 걸었는데,
# 그 규칙이 API(/api/*)의 403 안내까지 404 화면으로 덮어서 없앴다. 화면 목록은 frontend/src/app의 page.tsx와 같아야
# 한다(frontend/src/lib/pageRoutes.test.ts가 확인).
resource "aws_cloudfront_function" "pages" {
  name    = "housemuch-pages"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-JS
    var PAGES = ["/privacy", "/auth/done"];
    function handler(event) {
      var r = event.request;
      var last = r.uri.split("/").pop();
      if (r.uri !== "/" && last.indexOf(".") === -1) {
        var path = r.uri.replace(/\/$/, "");
        r.uri = PAGES.indexOf(path) === -1 ? "/404.html" : path + ".html";
      }
      return r;
    }
  JS
}

# /404.html을 보낼 때 상태 코드를 404로(검색 엔진·브라우저가 "없는 주소"로 알게)
resource "aws_cloudfront_function" "pages_status" {
  name    = "housemuch-pages-status"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-JS
    function handler(event) {
      var res = event.response;
      if (event.request.uri === "/404.html") {
        res.statusCode = 404;
        res.statusDescription = "Not Found";
      }
      return res;
    }
  JS
}

# /api/health → 서버의 /health (서버 라우트에는 /api가 없다)
resource "aws_cloudfront_function" "api_prefix" {
  name    = "housemuch-api-prefix"
  runtime = "cloudfront-js-2.0"
  publish = true
  code    = <<-JS
    function handler(event) {
      var r = event.request;
      r.uri = r.uri.substring(4) || "/";
      return r;
    }
  JS
}

# 화면 응답 보안 헤더(HSTS·X-Frame-Options·nosniff·Referrer-Policy 등, AWS 관리형). API 응답은 서버 Caddy가 붙인다
data "aws_cloudfront_response_headers_policy" "security" {
  name = "Managed-SecurityHeadersPolicy"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# API는 CloudFront에서 저장하지 않는다(로그인·상담·예산별 응답). 캐시는 서버(Redis·DB)에서.
# "UseOriginCacheControlHeaders" 정책은 Host 헤더를 캐시 키에 넣어 서버로 넘기므로 쓰지 않는다
# (서버 Caddy는 자기 이름(ORIGIN_HOST)으로 온 요청만 받는다)
data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

# 쿠키·쿼리·헤더를 모두 서버로(Host만 빼고: 서버 인증서 이름으로 찾아가게)
data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewerExceptHostHeader"
}

resource "aws_cloudfront_distribution" "web" {
  enabled             = true
  comment             = "housemuch"
  default_root_object = "index.html"
  http_version        = "http2and3"
  # 한국 포함 가격 등급(PriceClass_100은 아시아 제외)
  price_class = "PriceClass_200"

  origin {
    origin_id                = "web"
    domain_name              = aws_s3_bucket.web.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.web.id
  }

  origin {
    origin_id   = "api"
    domain_name = local.origin_host
    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
      # 상담 답(SSE)은 15초마다 빈 신호를 보내므로 60초 안에 늘 무언가 온다(app/api/v1/chat.py HEARTBEAT_S)
      origin_read_timeout      = 60
      origin_keepalive_timeout = 5
    }
    custom_header {
      name  = "X-Origin-Verify"
      value = var.origin_secret
    }
  }

  default_cache_behavior {
    target_origin_id           = "web"
    viewer_protocol_policy     = "redirect-to-https"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    cache_policy_id            = data.aws_cloudfront_cache_policy.optimized.id
    response_headers_policy_id = data.aws_cloudfront_response_headers_policy.security.id
    compress                   = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.pages.arn
    }
    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.pages_status.arn
    }
  }

  ordered_cache_behavior {
    path_pattern             = "/api/*"
    target_origin_id         = "api"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
    compress                 = true
    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.api_prefix.arn
    }
  }


  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  # 도메인을 정하면 ACM 인증서(us-east-1)와 aliases를 추가한다(docs/runbook.md)
  viewer_certificate {
    cloudfront_default_certificate = true
  }
}
