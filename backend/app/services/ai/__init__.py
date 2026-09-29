"""AI module: hybrid of internal models (local, learn from our data) and free external
providers (Gemini -> Groq -> OpenRouter, cached), plus rules as the last fallback.

Rules: AI suggests and explains, never decides or judges people; it only sees what the
current user may see; every output is logged (ai_predictions) with its model/version.
Self-contained like the community module (settings.py, jobs.py, events.py,
app/api/v1/ai.py). Turn it off with AI_ENABLED=false.
"""
