---
layout: single
title: "How LLMs Work: A Course Built from One Sentence"
list_title: "How LLMs Work: Start Here"
date: 2026-12-11 00:00:00+0000
description: "Six worked chapters build from Cats chase mice to learned embeddings, training, attention, transformer blocks, generation, and GPU serving."
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
blog_guide: true
mathjax: true
redirect_from:
  - /blog/2026/self-attention-kv-cache/
---

Start with one sentence:

> Cats chase mice.

How does that sentence become an input to a language model? What changes when the model trains? How do its numbers eventually become another piece of text?

This course builds the answers one calculation at a time. We keep the same sentence across six chapters. Each chapter introduces a problem, constructs a small solution, and then gives the mechanism its technical name. You need basic algebra; the few calculus ideas are explained through changes you can observe numerically.

**Begin with [Chapter 1: From a Sentence to Numbers]({% post_url artificial-intelligence/2026-12-11-llm-text-to-numbers %}).**

## Follow the sentence through six chapters

| Chapter | Question we work through | What you will calculate |
|---|---|---|
| [1. From a Sentence to Numbers]({% post_url artificial-intelligence/2026-12-11-llm-text-to-numbers %}) | Why does a token need an embedding rather than just an ID? | A row lookup, a simple score, and the actual input matrix |
| [2. Learning from Errors]({% post_url artificial-intelligence/2026-12-11-llm-learning-from-errors %}) | What does it mean for the model's numbers to be learned? | A probability, a prediction loss, and a parameter update |
| [3. Self-Attention]({% post_url artificial-intelligence/2026-12-11-llm-attention-worked-example %}) | How can one position use information from other positions? | Every projection, comparison, weight, and contribution in one head |
| [4. Inside a Transformer Block]({% post_url artificial-intelligence/2026-12-11-llm-transformer-block %}) | What happens to the row after attention? | Both residual additions, a complete MLP, and normalization |
| [5. Generating an Answer]({% post_url artificial-intelligence/2026-12-11-llm-generating-an-answer %}) | How do final numbers become text, instructions, and a conversation? | Vocabulary logits, selection probabilities, and a generation trace |
| [6. Inference and Serving]({% post_url artificial-intelligence/2026-12-11-llm-inference-and-serving %}) | Why do memory and scheduling matter to an LLM service? | Cache shapes, bytes per token, batching, and a routing decision |

Chapters 1–5 build the model mechanics. Chapter 6 uses those mechanics to reason about GPU memory, latency, concurrency, and system design.

## What the small numbers mean

All token IDs and numerical weights in our examples are invented. We choose small tables so you can reproduce the calculations by hand. When a later chapter continues a calculation, it uses the same earlier numbers. When it starts a separate teaching example, it says so.

These examples explain how the operations work. They are not a trained miniature model and do not prove that a real model represents a particular English concept in a particular coordinate.

We focus on causal, decoder-only transformer language models, a common family used for text generation. “Causal” means a position can read itself and earlier positions. “Decoder-only” identifies the model family; you do not need to understand the architecture before starting Chapter 1.

Later topics such as multimodal inputs, mixture-of-experts routing, and distributed training build on this foundation. We mention architectural differences where they change an inference calculation, rather than assuming one formula describes every LLM.
