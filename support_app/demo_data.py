"""Synthetic demo data for the analytics workspace.

Everything in this module is fictional sample data used to make the local demo
look alive. It is never presented as real customer traffic, and the UI labels
the workspace as a demo with synthetic data.
"""

from __future__ import annotations

import random
import uuid
from datetime import datetime, timedelta
from typing import Any

from .metrics import MetricsStore

INTERACTIONS: tuple[dict[str, Any], ...] = (
    {
        "question": "How long do I have to return an item?",
        "doc": "returns-and-refunds",
        "title": "Returns and Refunds Policy",
        "section": "Return window",
        "department": "Returns & Refunds",
        "answer": (
            "Any unused item in its original condition can be returned within 14 days "
            "of delivery. The 14-day clock starts on the day the carrier marks the "
            "package as delivered."
        ),
        "confidence": 0.88,
    },
    {
        "question": "When will my order arrive?",
        "doc": "shipping-and-delivery",
        "title": "Shipping and Delivery",
        "section": "Delivery times",
        "department": "Shipping & Delivery",
        "answer": (
            "Standard delivery usually takes 3–5 business days, while express delivery "
            "arrives in 1–2 business days. You can see the exact estimate on the order "
            "confirmation page."
        ),
        "confidence": 0.83,
    },
    {
        "question": "How do I track my package?",
        "doc": "shipping-and-delivery",
        "title": "Shipping and Delivery",
        "section": "Track your order",
        "department": "Shipping & Delivery",
        "answer": (
            "Open My Orders, select the order, and choose Track shipment. The tracking "
            "link is also included in your dispatch email."
        ),
        "confidence": 0.85,
    },
    {
        "question": "How do I reset my password?",
        "doc": "account-and-security",
        "title": "Account and Security",
        "section": "Reset your password",
        "department": "Account & Security",
        "answer": (
            "Choose Forgot password on the sign-in screen, enter the email linked to your "
            "account, and follow the reset link. The link expires after 30 minutes."
        ),
        "confidence": 0.81,
    },
    {
        "question": "How much is the Pro plan?",
        "doc": "pricing-and-plans",
        "title": "Pricing and Plans",
        "section": "Available plans",
        "department": "Billing & Subscriptions",
        "answer": (
            "The Pro plan is $29 per month, or $290 per year when billed annually. It "
            "includes unlimited orders and priority support."
        ),
        "confidence": 0.9,
    },
    {
        "question": "How do I cancel my subscription?",
        "doc": "pricing-and-plans",
        "title": "Pricing and Plans",
        "section": "Cancel your subscription",
        "department": "Billing & Subscriptions",
        "answer": (
            "Open Account, go to Billing, and select Cancel plan. Your benefits stay "
            "active until the end of the current billing period."
        ),
        "confidence": 0.79,
    },
    {
        "question": "Where can I find my invoices?",
        "doc": "pricing-and-plans",
        "title": "Pricing and Plans",
        "section": "Invoices and payment methods",
        "department": "Billing & Subscriptions",
        "answer": (
            "Every invoice is available under Account > Billing > Invoices. You can "
            "download a PDF copy or update the billing email at any time."
        ),
        "confidence": 0.82,
    },
    {
        "question": "My payment will not go through",
        "doc": "troubleshooting",
        "title": "Troubleshooting",
        "section": "Payment will not go through",
        "department": "Billing & Subscriptions",
        "answer": (
            "Check that the card number, expiry date, and billing address match, then try "
            "a different payment method. If the charge is still declined, your bank may "
            "be blocking the transaction."
        ),
        "confidence": 0.76,
    },
    {
        "question": "My coupon is not being applied",
        "doc": "troubleshooting",
        "title": "Troubleshooting",
        "section": "Coupon or promo code is not applied",
        "department": "Billing & Subscriptions",
        "answer": (
            "Confirm the code has not expired, check that the cart meets the minimum "
            "spend, and remove any other discount before applying it again."
        ),
        "confidence": 0.74,
    },
    {
        "question": "The app keeps freezing on checkout",
        "doc": "troubleshooting",
        "title": "Troubleshooting",
        "section": "App will not open or keeps freezing",
        "department": "General Support",
        "answer": (
            "Update the app to the latest version, clear the cache, and retry on a stable "
            "connection. If the freeze continues, send us the device model and app version."
        ),
        "confidence": 0.71,
    },
    {
        "question": "Can I change my delivery address after ordering?",
        "doc": "shipping-and-delivery",
        "title": "Shipping and Delivery",
        "section": "Change your delivery address",
        "department": "Shipping & Delivery",
        "answer": (
            "You can change the address from My Orders until the order is marked as "
            "dispatched. After dispatch, contact the carrier with your tracking number."
        ),
        "confidence": 0.78,
    },
    {
        "question": "Do you ship internationally?",
        "doc": "shipping-and-delivery",
        "title": "Shipping and Delivery",
        "section": "International orders and customs",
        "department": "Shipping & Delivery",
        "answer": (
            "We ship to 32 countries. International orders can take 7–14 business days, "
            "and any customs duties are paid by the recipient."
        ),
        "confidence": 0.8,
    },
    {
        "question": "How do I enable two-factor authentication?",
        "doc": "account-and-security",
        "title": "Account and Security",
        "section": "Enable two-factor authentication",
        "department": "Account & Security",
        "answer": (
            "Open Account > Security > Two-factor authentication and confirm with your "
            "password. You can use an authenticator app or a one-time code by email."
        ),
        "confidence": 0.84,
    },
    {
        "question": "How is my personal data protected?",
        "doc": "account-and-security",
        "title": "Account and Security",
        "section": "Data protection and privacy",
        "department": "Account & Security",
        "answer": (
            "We encrypt data in transit and at rest, limit staff access to support cases, "
            "and never sell personal data. You can request an export or deletion from "
            "Account > Privacy."
        ),
        "confidence": 0.77,
    },
    {
        "question": "When will I receive my refund?",
        "doc": "returns-and-refunds",
        "title": "Returns and Refunds Policy",
        "section": "When will I receive my refund?",
        "department": "Returns & Refunds",
        "answer": (
            "Refunds are issued within 3–5 business days after the returned item passes "
            "inspection. Your bank may take another 2–5 days to post the credit."
        ),
        "confidence": 0.86,
    },
    {
        "question": "Which items cannot be returned?",
        "doc": "returns-and-refunds",
        "title": "Returns and Refunds Policy",
        "section": "Items excluded from returns",
        "department": "Returns & Refunds",
        "answer": (
            "Personalized items, intimate apparel, and opened hygiene products cannot be "
            "returned unless they arrived damaged or incorrect."
        ),
        "confidence": 0.8,
    },
)

ESCALATIONS: tuple[dict[str, Any], ...] = (
    {
        "question": "Do you offer a discount for a 200-unit corporate order?",
        "department": "Billing & Subscriptions",
    },
    {
        "question": "Can you refund my order to a different card than the one I paid with?",
        "department": "Returns & Refunds",
    },
    {
        "question": "Is my account data stored inside the European Union?",
        "department": "Account & Security",
    },
    {
        "question": "Can you hold my parcel at the depot for collection?",
        "department": "Shipping & Delivery",
    },
    {
        "question": "My invoice has the wrong VAT number, can you reissue it?",
        "department": "Billing & Subscriptions",
    },
    {
        "question": "Do you price match products from another retailer?",
        "department": "Billing & Subscriptions",
    },
    {
        "question": "Can I merge two accounts with the same email address?",
        "department": "Account & Security",
    },
)

POSITIVE_NOTES = ("Clear and quick, thanks!", "Exactly what I needed.", "", "")
NEGATIVE_NOTES = ("Didn't answer my question.", "Still confused about the timing.")


def demo_state(days: int = 30, seed: int = 7) -> dict[str, Any]:
    """Build a synthetic workspace with conversations, ratings and tickets."""
    rng = random.Random(seed)
    now = datetime.now().replace(microsecond=0)
    messages: list[dict[str, Any]] = []
    feedback: dict[str, Any] = {}
    tickets: dict[str, Any] = {}

    for offset in range(days - 1, -1, -1):
        day = now - timedelta(days=offset)
        weekday = day.weekday()
        base = 6 if weekday < 5 else 3
        session_count = max(1, int(rng.gauss(base, 1.4)))

        for _ in range(session_count):
            session_id = str(uuid.uuid4())
            session_time = day.replace(
                hour=rng.randint(8, 20),
                minute=rng.randint(0, 59),
                second=rng.randint(0, 59),
            )
            if session_time > now:
                session_time = now - timedelta(minutes=rng.randint(5, 50))

            turns = 1 if rng.random() < 0.78 else 2
            for turn in range(turns):
                message_id = str(uuid.uuid4())
                at = session_time + timedelta(minutes=turn * rng.randint(2, 9))
                if at > now:
                    at = now
                escalated = rng.random() < 0.18

                if escalated:
                    case = rng.choice(ESCALATIONS)
                    confidence = round(rng.uniform(0.12, 0.36), 3)
                    ticket_id = (
                        "T-"
                        + at.strftime("%Y%m%d")
                        + "-"
                        + uuid.uuid4().hex[:4].upper()
                    )
                    while ticket_id in tickets:
                        ticket_id = (
                            "T-"
                            + at.strftime("%Y%m%d")
                            + "-"
                            + uuid.uuid4().hex[:4].upper()
                        )
                    status = rng.choices(
                        ["open", "in_progress", "resolved"], weights=[45, 25, 30]
                    )[0]
                    tickets[ticket_id] = {
                        "id": ticket_id,
                        "message": case["question"],
                        "department": case["department"],
                        "confidence": confidence,
                        "suggested_sources": ["account-and-security"]
                        if case["department"] == "Account & Security"
                        else [],
                        "session_id": session_id,
                        "status": status,
                        "priority": "high" if confidence < 0.2 else "normal",
                        "created_at": at.isoformat(timespec="seconds"),
                        "updated_at": (
                            at + timedelta(hours=rng.randint(1, 30))
                        ).isoformat(timespec="seconds"),
                    }
                    answer = (
                        "I couldn't find a reliable answer in Nova Store's knowledge base "
                        f"for that. I've routed your request to the {case['department']} "
                        "team and you'll hear back at support@novastore.example. "
                        f"Ticket reference: {ticket_id}."
                    )
                    action = "escalate"
                    mode = "routing"
                    sources = [
                        {
                            "doc": "account-and-security",
                            "title": "Account and Security",
                            "section": "Data protection and privacy",
                        }
                    ]
                    department = case["department"]
                else:
                    case = rng.choice(INTERACTIONS)
                    answer = case["answer"]
                    action = "answer"
                    mode = "offline"
                    ticket_id = None
                    department = case["department"]
                    confidence = round(
                        max(0.44, min(0.97, case["confidence"] + rng.uniform(-0.06, 0.05))),
                        3,
                    )
                    sources = [
                        {
                            "doc": case["doc"],
                            "title": case["title"],
                            "section": case["section"],
                        }
                    ]
                    if rng.random() < 0.45:
                        good = rng.random() < 0.86
                        rating = rng.choice([5, 5, 5, 4]) if good else rng.choice([2, 3])
                        feedback[message_id] = {
                            "rating": rating,
                            "comment": rng.choice(
                                POSITIVE_NOTES if good else NEGATIVE_NOTES
                            ),
                            "at": (at + timedelta(minutes=2)).isoformat(timespec="seconds"),
                        }

                messages.append(
                    {
                        "message_id": message_id,
                        "session_id": session_id,
                        "message": case.get("question", ""),
                        "answer": answer,
                        "action": action,
                        "confidence": confidence,
                        "latency_ms": rng.randint(4, 38),
                        "mode": mode,
                        "department": department,
                        "ticket_id": ticket_id,
                        "sources": sources,
                        "at": at.isoformat(timespec="seconds"),
                    }
                )

    return {"messages": messages, "feedback": feedback, "tickets": tickets}


def seed_demo(store: MetricsStore, days: int = 30, seed: int = 7) -> dict[str, int]:
    state = demo_state(days=days, seed=seed)
    store.replace_state(state)
    return {
        "messages": len(state["messages"]),
        "conversations": len({m["session_id"] for m in state["messages"]}),
        "tickets": len(state["tickets"]),
        "feedback": len(state["feedback"]),
    }
