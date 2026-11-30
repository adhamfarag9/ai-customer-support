# Ready-to-post LinkedIn draft

I built a customer support agent that doesn't make things up.

Simple idea: instead of sending a generic reply, the agent reads the store's own documents, returns the answer **with the article and section it came from**, shows a confidence score, and — if the question is outside that knowledge — opens a ticket and routes it to the right team.

What's inside:
• English-first answers from 5 policy documents (Arabic still works as a fallback)
• Confidence scoring + automatic routing to Shipping, Returns, Billing, Security, or General Support
• Live CSAT, direct-resolution rate, and response-time dashboard
• Runs with no API key; add a key and it switches to an LLM with the same citations
• 14 test questions: 100% correct source, 100% correct answer/handoff decision

The part I liked most: customising it for a new client only means replacing markdown files and two environment variables. I can ship one for a completely different industry in the same day.

Repo: https://github.com/adhamfarag9/ai-customer-support
Live demo: link in the first comment once deployed

If your support team keeps answering the same questions, comment below and I'll tell you which documents we should start with 👇

#AI #CustomerSupport #RAG #FastAPI #Portfolio #Backend #Automation #LLM
