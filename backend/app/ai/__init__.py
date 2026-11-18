"""ai 계층: LangGraph 챗봇 흐름, 근거 검색(RAG), LangChain 모델 설정.

규칙: LLM 제공자 패키지(langchain_google_genai)는 이 계층에서만 import한다.
그래야 제공자나 모델을 바꿀 때 이 폴더만 고치면 된다. (ADR-0005)
"""
