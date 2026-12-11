---
layout: single
title: "How LLMs Work, Part 1: From a Sentence to Numbers: Why Embeddings Exist"
list_title: "01. From a Sentence to Numbers: Why Embeddings Exist"
date: 2026-12-11 00:00:00+0000
description: "Build tokenization and embeddings from a concrete problem: how can a model calculate with text without treating word IDs as quantities?"
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
tags: [llm, transformers, llm-course]
mathjax: true
---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-learning-from-errors %})

You type:

> Cats chase mice.

A program can store those characters. It can count them, compare them, and print them again. But suppose we want a program to continue the sentence with something sensible. The string alone does not tell it which continuation to choose.

We will build the missing pieces gradually. Our first problem is narrow: **what numbers should a language model receive when it reads this sentence?** We will not introduce attention or transformer layers until we have something concrete for them to operate on.

## Split the sentence before doing arithmetic

One possibility is to give every possible sentence its own number. That would fail immediately: users can write sentences the program has never seen.

We need reusable pieces. The simplest teaching example is to split words and punctuation:

| Piece, in order | Number assigned to it |
|---|---:|
| `Cats` | 0 |
| <code style="white-space: pre"> chase</code> | 1 |
| <code style="white-space: pre"> mice</code> | 2 |
| `.` | 3 |

The leading spaces are included in two pieces. This lets the pieces join back into the original text. These pieces are called **tokens**, and the assigned numbers are **token IDs**.

Our sentence becomes `[0, 1, 2, 3]`. The IDs are made up for this series. They are not IDs from a real tokenizer.

![The sentence is split into four exact text pieces, each mapped to an invented token ID. The leading spaces are visible.](/assets/img/llm-course/01-token-strip.svg)

The list of all supported pieces is the **vocabulary**. The procedure that turns text into those pieces and IDs is the **tokenizer**. A tokenizer is a separate component; it does not need to understand the sentence to split it.

### Why not always use whole words?

Suppose a model has a token for `play` but no token for `playfulness`. With a whole-word-only vocabulary, that unfamiliar word would be a problem. If the vocabulary contains smaller pieces, the tokenizer might instead produce `play`, `ful`, and `ness`.

The exact split depends on the tokenizer. It might choose different pieces from these. Spaces, punctuation, capital letters, and spelling can all change the split. Many tokenizers use bytes or byte-based pieces so unfamiliar text can still be represented.

One common family of tokenization methods starts with small pieces and repeatedly merges frequently occurring adjacent pairs. This is called **byte-pair encoding**, or **BPE**. The result balances reusable small pieces with longer pieces that frequently occur together. Tokenization is useful even when you do not know the particular merging algorithm.

The important consequence for now: **one token is not necessarily one word**. A ten-word question can take more than ten model steps to generate.

## Why the ID alone is a poor input for learning

Extend our toy vocabulary:

| Token | ID |
|---|---:|
| `Cats` | 0 |
| <code style="white-space: pre"> chase</code> | 1 |
| <code style="white-space: pre"> mice</code> | 2 |
| `.` | 3 |
| `Dogs` | 4 |

The distance between IDs 0 and 1 is smaller than the distance between IDs 0 and 4. Does that make “Cats” more related to “chase” than to “Dogs”? No. We assigned the row numbers arbitrarily.

If we feed the ID as a scalar into a formula such as `2 × ID`, we introduce a numerical order that has nothing to do with the language task. Renumbering the vocabulary would change the calculation for an irrelevant reason.

We want the ID to select a representation whose numbers **can be adjusted to help predictions**. The ID itself should remain a stable name for the token.

## Replace each ID with an adjustable row

Imagine a table stored with the model:

| Row selected by ID | Token shown for us | First stored number | Second stored number |
|---:|---|---:|---:|
| 0 | `Cats` | 1.0 | 0.0 |
| 1 | <code style="white-space: pre"> chase</code> | 0.0 | 1.0 |
| 2 | <code style="white-space: pre"> mice</code> | 1.0 | 1.0 |
| 3 | `.` | -0.5 | -0.5 |
| 4 | `Dogs` | 0.9 | 0.1 |

Looking up ID 0 means “read the two numbers in row 0.” It returns `[1.0, 0.0]`. ID 4 returns `[0.9, 0.1]`.

Now the model can apply the same arithmetic to different tokens while receiving a different adjustable input for each one.

Here is a small illustration. Suppose a later calculation uses:

$$
\text{score} = 2 \times \text{first number} + \text{second number}.
$$

The row for `Cats` gives `2 × 1.0 + 0.0 = 2.0`. The row for `Dogs` gives `2 × 0.9 + 0.1 = 1.9`. The row for <code style="white-space: pre"> chase</code> gives `2 × 0.0 + 1.0 = 1.0`.

Because the first two rows have similar coordinates, this particular calculation treats them similarly, even though their IDs are far apart. More importantly, training can change the stored coordinates and the scoring rule when doing so improves predictions. We now have something useful to learn.

**That adjustable row is the token's embedding.** The name comes after the mechanism: a token selects a row of numbers, and later computations use that row. It is not an English explanation hidden in a table cell.

Our table is invented to make the arithmetic visible. We have not trained it. The example shows what a learned representation allows, not proof that every trained model places all related tokens close together.

## Where do those numbers come from?

In training from scratch, the table usually begins with small random numbers. The model tries to predict following tokens. When a prediction is poor, the training procedure calculates how to change its numbers to improve that prediction.

Some of the numbers it changes are in this table. Other changes happen in the computations that use the table. After many examples, the table and the rest of the model have been adjusted together.

This explains the word **learned**. A person does not usually fill in columns named “is an animal” and “is plural.” The useful distinctions develop through the prediction task, and individual columns need not have an easy English meaning.

Training a table with two numbers per token would be very restrictive. Actual models often give each token hundreds or thousands of numbers so later computations have more room to represent useful distinctions. [Chapter 2]({% post_url artificial-intelligence/2026-12-11-llm-learning-from-errors %}) calculates an actual training update.

## What are vectors, dimensions, and matrices here?

We already have all three objects. We only need their mathematical names.

The ordered row `[1.0, 0.0]` is a **vector**. It has two entries, so its **dimension** is two. A dimension here is a coordinate in the representation; it does not mean a physical direction or a named category.

A rectangular table of rows is a **matrix**. The full vocabulary table is usually written $$E$$. In our example, $$E$$ has five rows and two columns, so its **shape** is `(5, 2)`. “Shape” simply reports row count and column count.

But our prompt uses only four vocabulary entries. Select rows 0, 1, 2, and 3 from $$E$$, in that order, to build a second table:

$$
X = \begin{bmatrix}
1 & 0 \\
0 & 1 \\
1 & 1 \\
-0.5 & -0.5
\end{bmatrix}.
$$

![Four selected rows from the five-row vocabulary table become the four-row input matrix. Dogs remains in the vocabulary but is not copied into this prompt.](/assets/img/llm-course/01-embedding-lookup.svg)

$$X$$ has shape `(4, 2)`: four prompt positions, with two numbers at each position. $$E$$ contains a representation for every vocabulary entry; $$X$$ contains only the entries used by this prompt. They are different tables with different jobs.

If an input ID sequence contains ID 0 twice, row 0 of $$E$$ is selected twice. Those two starting rows are equal. Later computation will distinguish them using their positions and surrounding text.

## Reproduce the lookup in Python

```python
# The rows match the invented vocabulary table above.
embedding_table = [
    [1.0, 0.0],    # Cats: ID 0
    [0.0, 1.0],    # space + chase: ID 1
    [1.0, 1.0],    # space + mice: ID 2
    [-0.5, -0.5],  # period: ID 3
    [0.9, 0.1],    # Dogs: ID 4
]

prompt_ids = [0, 1, 2, 3]
X = [embedding_table[token_id][:] for token_id in prompt_ids]
print(X)
# [[1.0, 0.0], [0.0, 1.0], [1.0, 1.0], [-0.5, -0.5]]
```

No meaning was inferred during this lookup. We simply selected stored numbers. If you change the prompt, you select different rows. If training changes the table, the same IDs can return different numbers in a later model checkpoint.

## What this step has not solved

The row for <code style="white-space: pre"> chase</code> starts the same in “Cats chase mice.” and “Dogs chase balls.” The lookup does not inspect the other tokens. It has not yet represented who is chasing what.

We have solved how to give each token an adjustable numerical starting point. We still need to explain how the model learns those numbers, mixes information across positions, and turns the result into a continuation. Those are the next chapters.

**Try it:** if every embedding row contains four numbers and the prompt contains seven tokens, how large is its input matrix?

<details markdown="1">
<summary>Show the answer</summary>

Seven rows and four columns, shape `(7, 4)`. The number of vocabulary entries does not determine the number of prompt rows.

</details>

---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-learning-from-errors %})
