---
layout: single
title: "How LLMs Work, Part 3: Self-Attention: Calculate Where Information Comes From"
list_title: "03. Self-Attention: Calculate Where Information Comes From"
date: 2026-12-11 00:00:00+0000
description: "Work through one complete attention head, including projections, dot products, transpose, scaling, masking, and a weighted sum."
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
tags: [llm, transformers, llm-course]
mathjax: true
---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-learning-from-errors %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-transformer-block %})

After Chapter 1, each token has a numerical starting row. After Chapter 2, we know that training adjusts those rows and the calculations that use them. But our input lookup still has a limitation: the row for <code style="white-space: pre"> chase</code> starts the same in “Cats chase mice” and “Dogs chase balls.”

The model needs a calculation through which **one position can use information from other positions**. We will build that calculation, called self-attention, rather than begin with its compact equation.

## First decide what an information mixture would do

Take the three-token prefix:

> Cats chase mice

Suppose the position for <code style="white-space: pre"> mice</code> receives these two-number contributions:

| Source position | Numbers it can contribute |
|---|---|
| `Cats` | `[1, 0]` |
| <code style="white-space: pre"> chase</code> | `[0, 1]` |
| <code style="white-space: pre"> mice</code> | `[1, 1]` |

If we choose weights of 10%, 30%, and 60%, the mixture is:

$$
0.1[1,0]+0.3[0,1]+0.6[1,1]=[0.7,0.9].
$$

The first output coordinate is `0.1 × 1 + 0.3 × 0 + 0.6 × 1 = 0.7`. The second is `0.1 × 0 + 0.3 × 1 + 0.6 × 1 = 0.9`.

This gives us a way to move information between positions. We do not want to choose those percentages by hand for every sentence. The model needs to calculate them from its current input.

That is the central job of attention: calculate weights, then use them to mix contributions.

## Separate the matching calculation from the contribution

For a particular position to decide how much to read from another, we need two things to compare:

- A vector produced by the reading position: its **query**.
- A vector produced by a potential source position: its **key**.

Their comparison gives a score. The source also produces a third vector, its **value**, containing the numbers that will actually be mixed.

The distinction matters. A numerical feature useful for choosing a source need not be the same feature useful to pass forward from that source. Separate learned transformations let those roles differ.

A query is not a written question, and a key is not a token ID. All three are vectors computed from the position's current representation.

## Compute those three vectors with small matrices

Use the first three rows from Chapter 1. We omit the period here so we can fit the entire calculation on the page:

$$
X=\begin{bmatrix}1&0\\0&1\\1&1\end{bmatrix}.
$$

The rows represent `Cats`, <code style="white-space: pre"> chase</code>, and <code style="white-space: pre"> mice</code>, in that order. Each row has two numbers.

We will multiply each row by three learned weight tables:

$$
W_Q=\begin{bmatrix}1&0\\0&1\end{bmatrix},\qquad
W_K=\begin{bmatrix}1&0\\0&2\end{bmatrix},\qquad
W_V=\begin{bmatrix}1&0\\0&1\end{bmatrix}.
$$

These are deliberately chosen teaching weights. In a trained model, the optimization process learns the entries. Within this head, the same weight table is applied at every position.

To multiply a row by a table, compare the row with each column: multiply matching entries and add. For the <code style="white-space: pre"> mice</code> row and $$W_K$$:

$$
[1,1]W_K=[1\times1+1\times0,\;1\times0+1\times2]=[1,2].
$$

Apply the same rule to every row:

$$
Q=XW_Q=\begin{bmatrix}1&0\\0&1\\1&1\end{bmatrix},\quad
K=XW_K=\begin{bmatrix}1&0\\0&2\\1&2\end{bmatrix},\quad
V=XW_V=\begin{bmatrix}1&0\\0&1\\1&1\end{bmatrix}.
$$

Capital $$Q$$, $$K$$, and $$V$$ name the full tables. A lowercase label such as $$q_2$$ means one row. We count positions from zero, so $$q_2=[1,1]$$ is the query for <code style="white-space: pre"> mice</code>.

![The same three input rows go through three explicit matrices. The key projection doubles the second coordinate, while the query and value projections leave the teaching vectors unchanged.](/assets/img/llm-course/03-projections.svg)

The query and value tables happen to equal the input in this example because their weights are identity matrices. That is a simplification, not a requirement of attention.

## Compare the mice query with each key

For each pair of vectors, multiply corresponding entries and add. This operation is the **dot product**:

$$
[a,b]\cdot[c,d]=ac+bd.
$$

For $$q_2=[1,1]$$:

| Source | Key | Query/key dot product |
|---|---|---:|
| `Cats` | `[1, 0]` | `1 × 1 + 1 × 0 = 1` |
| <code style="white-space: pre"> chase</code> | `[0, 2]` | `1 × 0 + 1 × 2 = 2` |
| <code style="white-space: pre"> mice</code> | `[1, 2]` | `1 × 1 + 1 × 2 = 3` |

We have calculated scores `[1, 2, 3]`. A higher score will receive more weight after the next steps. These invented weights do not demonstrate which token a trained model ought to favor. They demonstrate the operation.

## Why the transpose appears

The preceding table compares one query row with every key row. To do the comparisons for all queries together, we can use matrix multiplication.

Matrix multiplication compares a row on the left with a column on the right. Our keys are rows, so we turn each key row into a column. That rearrangement is a **transpose**, written $$K^\top$$:

$$
K=\begin{bmatrix}1&0\\0&2\\1&2\end{bmatrix}
\quad\longrightarrow\quad
K^\top=\begin{bmatrix}1&0&1\\0&2&2\end{bmatrix}.
$$

![Each colored key row is turned into a column of the same color. Query rows multiplied by key columns create a three-by-three score grid.](/assets/img/llm-course/03-transpose.svg)

Now `(3, 2) × (2, 3)` produces `(3, 3)`. Each output cell compares one query with one key:

$$
QK^\top=\begin{bmatrix}1&0&1\\0&2&2\\1&2&3\end{bmatrix}.
$$

The last row is `[1, 2, 3]`, exactly the scores we calculated individually. The transpose changes how the same key numbers are arranged; it is not a new learned transformation.

## Scale the scores and block the future

A dot product adds one term per coordinate. As the query/key width increases, typical dot-product magnitudes can grow. Attention divides the scores by the square root of that width. Here the width is two:

$$
[1,2,3]/\sqrt{2}\approx[0.7071,1.4142,2.1213].
$$

This scaling helps avoid making the next step excessively concentrated solely because the vectors are wider. More precisely, independent, zero-mean, unit-variance coordinates give the unscaled dot product variance equal to the width; this division makes that variance one under those assumptions.

We also need to prevent target leakage. When training on “Cats chase mice,” the <code style="white-space: pre"> chase</code> position predicts <code style="white-space: pre"> mice</code>. If it could read the input representation of <code style="white-space: pre"> mice</code>, the target would already be visible.

A **causal mask** therefore permits each query to read itself and earlier positions, and blocks later positions:

![A triangular score grid shows Cats reading only Cats, chase reading Cats and chase, and mice reading all three. Future cells are crossed out.](/assets/img/llm-course/03-mask.svg)

Blocked scores are set to negative infinity before converting to weights, so they receive weight zero. In our final query row, every position is visible; no entry is blocked.

## Turn scores into weights, then use the values

Use the softmax calculation introduced in Chapter 2:

| Source | Scaled score | Exponential | Normalized weight |
|---|---:|---:|---:|
| `Cats` | 0.7071 | 2.0281 | 0.1400 |
| <code style="white-space: pre"> chase</code> | 1.4142 | 4.1133 | 0.2840 |
| <code style="white-space: pre"> mice</code> | 2.1213 | 8.3421 | 0.5760 |

The exponentials sum to about `14.4835`. Divide each by that sum. The resulting weights add to one.

Softmax runs separately for each query row. A score of zero would still get positive weight because $$\exp(0)=1$$. A masked score gets zero weight because $$\exp(-\infty)=0$$.

Now mix **values**, using the weights just calculated:

$$
o_2\approx0.140[1,0]+0.284[0,1]+0.576[1,1]=[0.716,0.860].
$$

![Three weighted value vectors add coordinate by coordinate to produce the mice attention output. The arrows are labeled with their calculated weights.](/assets/img/llm-course/03-value-mixture.svg)

The result contains contributions from multiple positions. Attention does not normally copy just the top-scoring token. It also does not output an English phrase explaining the mixture; it outputs more numbers for later layers to use.

We can finally read the compressed formula:

$$
A=\operatorname{softmax}_{\text{row}}\left(\frac{QK^\top}{\sqrt{d_k}}+M\right),\qquad O=AV.
$$

$$d_k$$ is the query/key width, two here. $$M$$ is zero at allowed positions and negative infinity at blocked ones. $$A$$ stores the calculated weights, and $$O$$ stores one mixed value vector per query. This is the scaled dot-product operation described in [Attention Is All You Need](https://arxiv.org/abs/1706.03762).

## Several heads can make different mixtures

One set of query, key, and value projections gives one **attention head**. Another head has different learned projections, so the same input can produce a different pattern of weights and different content to pass forward.

A model joins head outputs and uses another learned matrix, $$W_O$$, to map them back to the model's working width. We will use that result in the next chapter.

We have not claimed that a head must specialize in a fixed grammatical rule. Nor does an attention picture explain a whole prediction: other heads, values, feed-forward computation, and later layers also matter.

**Try it:** position 1 is <code style="white-space: pre"> chase</code>. How many of our three values may its query read?

<details markdown="1">
<summary>Show the answer</summary>

Two: `Cats` and <code style="white-space: pre"> chase</code>. It cannot read the later <code style="white-space: pre"> mice</code> input. It can still produce vocabulary scores predicting <code style="white-space: pre"> mice</code>; a possible output token does not have to be visible in the input.

</details>

---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-learning-from-errors %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-transformer-block %})
