---
layout: single
title: "How LLMs Work, Part 5: From Numbers to an Answer: Predict, Choose, Repeat"
list_title: "05. From Numbers to an Answer: Predict, Choose, Repeat"
date: 2026-12-11 00:00:00+0000
description: "Calculate vocabulary scores and probabilities, follow a generation trace, and connect instruction training, context, retrieval, and tools."
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
tags: [llm, transformers, llm-course]
mathjax: true
---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-transformer-block %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-inference-and-serving %})

Our model can now represent tokens as numbers and update those numbers through transformer blocks. We still need to cross the final gap: **how do the numbers become a word on the screen?**

Return to the full prompt:

> Cats chase mice.

It has four tokens in our teaching tokenizer. After all the blocks, there is still one row per input position. We will use the final row, belonging to the period, to predict what follows the prompt.

## Give every possible next token a score

Imagine the final period row is `[1, 2]`. We are choosing this row for a small output-layer example; it is not the result of the <code style="white-space: pre"> mice</code> block trace in Chapter 4. A full model would calculate it by passing the period through all of its blocks.

Enlarge our teaching vocabulary with possible continuations <code style="white-space: pre"> They</code>, <code style="white-space: pre"> Then</code>, and an end marker. A real output layer scores the entire vocabulary; we will show just these three choices.

Choose one column of learned weights per choice:

$$
W_{\text{out}}=\begin{bmatrix}2&1&0\\0&0&0\end{bmatrix}.
$$

Multiply the last row by these columns:

$$
[1,2]W_{\text{out}}=[1\times2+2\times0,\;1\times1+2\times0,\;1\times0+2\times0]=[2,1,0].
$$

The first score belongs to <code style="white-space: pre"> They</code>, the second to <code style="white-space: pre"> Then</code>, and the third to the end marker. These raw vocabulary scores are **logits**.

![A final two-coordinate row is dotted with three output columns. The three calculations produce logits 2, 1, and 0 for They, Then, and end.](/assets/img/llm-course/05-output-scores.svg)

If the model width were 4,096 and its vocabulary had 50,000 entries, the output weight matrix would have 4,096 rows and 50,000 columns. The operation is the same as our example, just much larger.

Some models share the output weights with the input embedding table, using its transpose. That is called **weight tying**. The roles are still different: input lookup selects a row by ID; output scoring compares a final representation with candidate token weights.

## Calculate probabilities from the scores

Use softmax, the same conversion we used for training and attention:

| Candidate | Logit | Exponential | Probability |
|---|---:|---:|---:|
| <code style="white-space: pre"> They</code> | 2 | 7.3891 | 0.6652 |
| <code style="white-space: pre"> Then</code> | 1 | 2.7183 | 0.2447 |
| End marker | 0 | 1.0000 | 0.0900 |

The denominator is `7.3891 + 2.7183 + 1 = 11.1074`. Each probability is the corresponding exponential divided by that denominator. The probabilities sum to one, apart from rounding.

A probability of 66.5% means this toy model favors <code style="white-space: pre"> They</code> among these choices in this context. It does not mean there is a 66.5% probability that some factual claim in the eventual response is true.

## Choose a token: highest score or sampling?

The model has produced a distribution. The serving program now chooses from it.

**Greedy decoding** chooses the highest-scoring token. It would select <code style="white-space: pre"> They</code> here. This is a local choice: picking the most likely token at every step does not necessarily produce the most likely complete sequence.

**Sampling** draws from the distribution. You can picture a number line from zero to one divided into intervals:

- <code style="white-space: pre"> They</code>: from 0 to about 0.6652.
- <code style="white-space: pre"> Then</code>: from about 0.6652 to 0.9100.
- End: the remaining interval up to 1.

Draw a uniform random number. A draw of `0.42` selects <code style="white-space: pre"> They</code>; `0.80` selects <code style="white-space: pre"> Then</code>; `0.96` ends the response.

![A probability strip partitions the interval from zero to one. Three marked draws land in the They, Then, and end intervals.](/assets/img/llm-course/05-sampling.svg)

Once two runs choose different tokens, the next input sequences differ too. Their later predictions can diverge even further. This is one reason the same question can receive different answers.

### Temperature changes how concentrated the choices are

Before softmax, divide logits by a positive **temperature**. At temperature one, the scores remain `[2, 1, 0]`. At temperature `0.5`, they become `[4, 2, 0]`, making the largest score more dominant:

| Temperature | <code style="white-space: pre"> They</code> | <code style="white-space: pre"> Then</code> | End |
|---:|---:|---:|---:|
| 1.0 | 0.6652 | 0.2447 | 0.0900 |
| 0.5 | 0.8668 | 0.1173 | 0.0159 |

Conventionally, a temperature-zero setting selects greedily; it is not literal division by zero. Lower temperature changes selection behavior, not the model's underlying factual knowledge.

**Top-p sampling** is another filter: sort candidates by probability, keep a smallest leading set whose total reaches a threshold, and sample after renormalizing that set. With our original distribution and a threshold of `0.9`, the first two choices together reach about `0.91`, so the end marker is removed for that step. Applying such a filter can change which endings remain available.

## Follow the complete generation loop

Suppose selection chooses <code style="white-space: pre"> They</code>. The displayed text can now include that piece, but the model has not yet processed it as an input token.

The next step appends <code style="white-space: pre"> They</code>, looks up its embedding, and processes the extended sequence to predict another token. Imagine this run continues:

| Model has processed | Selection from its next-token scores | Text added to the response |
|---|---|---|
| `Cats chase mice.` | <code style="white-space: pre"> They</code> | <code style="white-space: pre"> They</code> |
| `Cats chase mice. They` | <code style="white-space: pre"> run</code> | <code style="white-space: pre"> run</code> |
| `Cats chase mice. They run` | `.` | `.` |
| `Cats chase mice. They run.` | End marker | Nothing visible; stop |

Only the first row's distribution was calculated above. The later selections illustrate the sequence of events; we have not derived them from our toy weights.

![A generation trace shows the processed prefix, selected next token, and next input at each step. Selection precedes processing of that token.](/assets/img/llm-course/05-generation-trace.svg)

This is **autoregressive generation**: each chosen output token becomes part of the context for predicting the next token. The entire sentence is not selected in one operation.

A program may stop on an end marker, an output token limit, or another stopping rule. The tokenizer converts the chosen token IDs back into text. Streaming sends pieces as they become available, so the user can begin reading before generation ends.

Naively, the model could recompute the whole prefix each time. Chapter 6 shows how caching makes this loop much less wasteful without changing its intended computation.

### How much of the conversation can it use?

The sequence supplied for the current computation is the **context**. It can contain instructions, earlier messages, documents, and the response generated so far. The model has a finite **context window**: a limit on how many token positions it can use in a request. Interfaces can also impose separate input and output limits.

For a hypothetical total window of 8,192 tokens, supplying 6,000 input tokens leaves at most 2,192 positions for generated output, subject to those other limits. An application may need to omit, retrieve, or summarize earlier messages to fit. Keeping a conversation in a database does not mean every stored message is present in the model's current context.

Fitting text into the window is only the first requirement. It does not guarantee the model will correctly use every relevant detail in a long input.

## Why this can answer questions instead of just continue a story

The model predicts a continuation of the **actual input sequence**, which can contain more than the visible user question.

A chat application formats role boundaries and messages. A simplified illustration is:

```text
[system] Explain things clearly.
[user] What does "Cats chase mice" mean?
[assistant]
```

The brackets here are illustrative, not a real model's exact chat template. Different models use different special markers. The assistant response is the continuation after that final marker.

Broad next-token training, called **pretraining**, teaches patterns from text. A base pretrained model is not automatically a reliable instruction follower. It may have learned how conversations look without consistently adopting the behavior an application wants.

Further training can change that behavior:

1. **Supervised fine-tuning** uses examples of prompts and desired responses. The desired response tokens become prediction targets, often with loss applied specifically to the response portion.
2. **Preference training** uses judgments that one response is better than another to adjust which responses the model favors.
3. **Reinforcement learning** can adjust behavior using rewards, including human feedback or checkable outcomes such as a correct solution.

These are possible ingredients, not a mandatory recipe. [Training language models to follow instructions with human feedback](https://arxiv.org/abs/2203.02155) describes one concrete approach using demonstrations and ranked responses. The resulting models still made mistakes.

We can now distinguish two meanings of “the model learns from an example.” Fine-tuning changes parameters through training. Giving an example in a prompt changes the current input and can change behavior **without** changing parameters. The latter is often called in-context learning.

## Where facts, documents, and tools enter

Training can encode factual patterns across model weights, but the model does not necessarily perform a database lookup every time it answers. It can also memorize text. Neither behavior guarantees that its response is current or correct.

Suppose you ask about your company's refund policy. If the current policy was never in training, the model may lack the needed information. An application can retrieve the relevant document and place it in the input:

```text
Document excerpt: Refund requests are allowed within 14 days.
Question: Can I ask for a refund 10 days after purchase?
Answer using the document:
```

Now the model has evidence for this request. Retrieving and supplying evidence is commonly called **retrieval-augmented generation**, or **RAG**. It does not itself update the model's weights.

A tool extends the same loop with external execution. The model might output a structured request to a calculator. The application executes it and adds the result to the context; the model then continues with that result available. Generating a tool request and executing an action are separate steps.

Conversation memory also requires care: current context, cached intermediate vectors, learned parameters, and a database of saved messages are different things. An application can store old facts and supply them again later. A model does not ordinarily update its parameters just because a conversation mentioned them.

## Why fluent text can be false

Next-token training rewards predicting the data. It does not provide a truth checker for every generated claim. Missing evidence, conflicting training text, weak reasoning, or misleading context can produce a plausible but false continuation, often called a hallucination.

Longer reasoning can help on some tasks but can also contain errors. A confident tone is generated text too. For reliable use, check the outcome: compare factual claims with evidence, execute code tests, validate extracted fields, and verify that tool results actually support the answer.

**Try it:** after a token is selected, what must happen before the model can predict the token after it?

<details markdown="1">
<summary>Show the answer</summary>

The selected token must become an input and be processed through the model. A KV cache lets that happen while reusing the valid computations for the earlier prefix. Selection alone has not created the new token's internal keys and values.

</details>

---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-transformer-block %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-inference-and-serving %})
