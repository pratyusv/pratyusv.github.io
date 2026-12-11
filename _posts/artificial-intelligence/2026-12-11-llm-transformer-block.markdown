---
layout: single
title: "How LLMs Work, Part 4: Inside a Transformer Block: Follow the Actual Numbers"
list_title: "04. Inside a Transformer Block: Follow the Actual Numbers"
date: 2026-12-11 00:00:00+0000
description: "Calculate residual addition, a small feed-forward network, normalization, and position handling before stacking transformer blocks."
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
tags: [llm, transformers, llm-course]
mathjax: true
---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-attention-worked-example %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-generating-an-answer %})

Chapter 3 ended with the attention output `[0.716, 0.860]` for the <code style="white-space: pre"> mice</code> position in “Cats chase mice.”

We have not yet built a language model. We have calculated one way of moving information between positions. Now we will place that calculation inside one repeatable stage, follow the numbers through the stage, and see why a model repeats it.

That stage is a **transformer block**.

## Keep a running representation for each position

The input row for <code style="white-space: pre"> mice</code> was `[1, 1]`. The attention calculation produced a new pair of numbers from the visible positions. What should happen to the original row?

A transformer usually adds the calculated update to the row rather than simply replacing it. For any two-number input and update, addition works coordinate by coordinate:

$$
[1,1]+[0.716,0.860]=[1.716,1.860].
$$

That input-to-output addition path is called a **residual connection**. If an update is zero, the original row passes through unchanged. If the update has a negative coordinate, it can reduce or cancel an earlier coordinate. Addition does not guarantee that every earlier fact is preserved.

The direct path also helps train deep networks because gradients can flow through the addition without having to pass only through each learned transformation.

![Two input coordinates and two update coordinates are added in aligned columns. Both coordinates of the old row are visible in the addition, showing exactly what is carried forward.](/assets/img/llm-course/04-residual.svg)

The running rows are often called **hidden states**. “Hidden” means intermediate in the computation, not inaccessible or mystical. The initial embedding is one starting representation; after updates, the position has a different representation for this context.

## Finish the attention update before adding it

In a multi-head model, attention first joins the outputs of the heads and multiplies by an output projection. That projection returns the result to the same width as the running row, so the addition is valid.

For our teaching trace, use one head and choose an identity output projection:

$$
W_O=\begin{bmatrix}1&0\\0&1\end{bmatrix}.
$$

This makes the update equal to the attention output already calculated. With other weights, we would multiply by those weights before adding.

We will calculate this first block **without normalization or position transformations** so its numbers connect directly to Chapter 3. Both are important parts of practical models; we will show what each adds after the trace.

## A second calculation transforms each row on its own

After gathering information through attention, the model applies a small neural network to each row separately. It uses the same learned weights at every position. The standard name is **feed-forward network**, or **MLP**.

The MLP does not read other token rows directly. It can still use their information, because attention has already mixed some of that information into the row it receives.

Let the current <code style="white-space: pre"> mice</code> row be `[a, b] = [1.716, 1.860]`. Choose this first MLP weight matrix:

$$
W_1=\begin{bmatrix}1&0&1&-1\\0&1&-1&1\end{bmatrix}.
$$

Multiplication creates four intermediate coordinates:

$$
[a,b]W_1=[a,b,a-b,b-a]=[1.716,1.860,-0.144,0.144].
$$

We have expanded a two-number row into a four-number row. Each intermediate coordinate can combine the input coordinates differently.

## Why an activation function is needed

Next, apply a rule that keeps positive numbers and replaces negative numbers with zero:

$$
\operatorname{ReLU}(z)=\max(0,z).
$$

Our intermediate row becomes `[1.716, 1.860, 0, 0.144]`. This rule is an **activation function**. ReLU is a particularly simple teaching choice; practical models also use smooth or gated functions such as GELU and SwiGLU.

Why do anything besides multiply by another matrix? Two linear matrix multiplications in sequence can be combined into one matrix multiplication. Repeating only those operations would not create this kind of conditional behavior.

For example, the fourth coordinate is now `max(0, b − a)`. It contributes when `b` exceeds `a`, and contributes zero otherwise. That dependency on the input is nonlinear.

![A worked MLP trace expands two coordinates into four, zeros the negative coordinate with ReLU, and projects back to two coordinates.](/assets/img/llm-course/04-mlp.svg)

## Return to two coordinates and add again

Choose the second MLP weight matrix:

$$
W_2=\begin{bmatrix}0.1&0\\0&0.1\\0.2&0\\0&0.2\end{bmatrix}.
$$

The four-number intermediate row produces:

$$
\begin{aligned}
\text{first update coordinate}&=0.1\times1.716+0.2\times0=0.1716,\\
\text{second update coordinate}&=0.1\times1.860+0.2\times0.144=0.2148.
\end{aligned}
$$

The MLP output is `[0.1716, 0.2148]`. Add it to the row entering the MLP:

$$
[1.716,1.860]+[0.1716,0.2148]=[1.8876,2.0748].
$$

We can now account for every change in this simplified block:

| Stage | Row for <code style="white-space: pre"> mice</code> | Where the numbers came from |
|---|---|---|
| Block input | `[1, 1]` | Input representation from Chapter 1 |
| Attention update | `[0.716, 0.860]` | The weighted mixture in Chapter 3 |
| First addition | `[1.716, 1.860]` | Input plus attention update |
| MLP update | `[0.1716, 0.2148]` | Explicit expansion, ReLU, and contraction above |
| Second addition | `[1.8876, 2.0748]` | Current row plus MLP update |

These rounded numbers are consistent across the chapters. They are a toy calculation, not weights learned from a real language corpus. All positions go through the same kinds of operations, not just the final position we followed.

## Normalization: control the scale of a row

Repeated updates can change the numerical scale. Before a sublayer reads a row, many model designs normalize that row. The original running row can still travel along the residual path.

One method, [**RMSNorm**](https://arxiv.org/abs/1910.07467), divides each coordinate by the row's root mean square, then applies learned coordinate scales. For `[3, 4]`, ignoring the tiny stabilizing constant and choosing learned scales of one:

$$
\text{RMS}=\sqrt{(3^2+4^2)/2}=\sqrt{12.5}\approx3.5355,
$$

$$
[3,4]/3.5355\approx[0.8485,1.1314].
$$

This calculation changes scale. It does not mix token positions or turn the row into probabilities. Its entries need not add to one. Another common method, LayerNorm, subtracts the row's mean as well as rescaling it.

We omitted normalization from the numeric block trace above. If we inserted it there, we would have to recompute the projections and every subsequent number; we cannot simply claim the old numbers are the normalized result.

A common practical arrangement normalizes before each sublayer:

$$
\begin{aligned}
H' &= H+\operatorname{Attention}(\operatorname{Norm}(H)),\\
H_{\text{next}} &= H'+\operatorname{MLP}(\operatorname{Norm}(H')).
\end{aligned}
$$

$$H$$ means the table of running rows. The prime marks an intermediate result, and “next” means the table leaving this block. This formula abbreviates the two update-and-add steps we calculated.

## Position information: distinguish order from identity

There is another limitation in our simplified trace. We have not given it a general representation of order. “Cats chase mice” and “Mice chase cats” need different treatment even though they use the same kinds of words.

One approach adds a position-dependent row to each starting token row. If the same token occurs twice, its embedding lookup returns the same numbers, but its two position additions can differ.

![Two occurrences of Cats begin with the same embedding, but adding different position rows gives different inputs at positions zero and two.](/assets/img/llm-course/04-positions.svg)

Another approach, [**rotary position embeddings**](https://arxiv.org/abs/2104.09864), or **RoPE**, rotates pairs of query and key coordinates according to their positions. Rotating a pair of coordinates changes its direction in the plane. Because the rotation angles depend on position, query/key dot products also depend on relative positions.

Actual RoPE uses several coordinate pairs and rotation frequencies. It does not assign an English label such as “third word” to one coordinate. Position transformations describe order; the causal mask separately controls visibility. One does not replace the other.

## Why repeat the block?

After one block, the table still has one row per token and the same number of columns. Feed it into another block with different learned weights, and the next block can operate on information assembled by the first.

For instance, attention in an early block can move information from position 0 to position 1. A later block can use the updated position 1 when updating position 2. More layers allow successive transformations and routes for combining information.

This does not mean every model follows a universal progression from “grammar layer” to “reasoning layer.” Training determines how computation is distributed. Blocks share an architectural pattern, but usually have different learned parameters.

In a dense transformer, the MLP weights can also account for a large part of the parameter memory and computation. Attention is important, but it is not the entire model.

**Try it:** why must the MLP return to the model's working width before the residual addition?

<details markdown="1">
<summary>Show the answer</summary>

The addition pairs coordinates. We cannot add a four-number update directly to a two-number running row. Expansion creates a temporary wider representation; contraction returns the update to the required width.

</details>

---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-attention-worked-example %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-generating-an-answer %})
