import os

# Set before any import of the app: no key, no .env, no pacing. Tests never leave this computer.
os.environ["LLM_API_KEY"] = ""
os.environ["GEMINI_API_KEY"] = ""
os.environ["GEMINI_MODEL"] = "test-model"
os.environ["GEMINI_THINKING"] = ""
os.environ["DEMO_DELAY_SECONDS"] = "0"
