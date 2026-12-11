---
layout: single
title: "How LLMs Work, Part 2: How a Model Learns: Change a Number, Improve a Prediction"
list_title: "02. How a Model Learns: Change a Number, Improve a Prediction"
date: 2026-12-11 00:00:00+0000
description: "Train a two-choice predictor by hand, then follow the same error signal back into embeddings and transformer weights."
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
tags: [llm, transformers, llm-course]
mathjax: true
---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-text-to-numbers %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-attention-worked-example %})

In Chapter 1, we built a table of adjustable numbers for tokens. Calling the numbers “learned” leaves a crucial question unanswered: **what actually changes a number, and how does the program know which way to change it?**

We will train one number by hand before discussing a model with billions of them.

## Turn one sentence into prediction exercises

Use the same sentence:

> Cats chase mice.

A training program can make these examples directly from its four tokens:

| Input available to a prediction | Actual next token in this example |
|---|---|
| `Cats` | <code style="white-space: pre"> chase</code> |
| `Cats chase` | <code style="white-space: pre"> mice</code> |
| `Cats chase mice` | `.` |

No person needs to label these examples separately. The next piece of the text supplies the answer. This is the basis of **self-supervised next-token training**.

For the first exercise, the model must not read <code style="white-space: pre"> chase</code> before predicting it. For the second, it must not read <code style="white-space: pre"> mice</code>. We will enforce that rule with an attention mask in Chapter 3.

## A predictor small enough to train on paper

Focus on the second exercise: after `Cats chase`, predict <code style="white-space: pre"> mice</code>.

A real model scores its entire vocabulary. For now, allow only two possible outputs: <code style="white-space: pre"> mice</code> and <code style="white-space: pre"> dogs</code>. We will restore the full vocabulary in Chapter 5.

Let one adjustable number, $$w$$, determine the scores:

$$
\text{score for mice} = w, \qquad \text{score for dogs} = 0.
$$

A score can be any real number. It is not yet a probability. We need non-negative probabilities that add to one.

We use the exponential function, written $$\exp$$. You can calculate it with `math.exp` in Python. For this example, the useful facts are $$\exp(0)=1$$ and $$\exp(0.1)\approx1.1052$$.

Convert both scores using this rule:

$$
p(\text{mice}) = \frac{\exp(w)}{\exp(w)+\exp(0)},
\qquad
p(\text{dogs}) = \frac{\exp(0)}{\exp(w)+\exp(0)}.
$$

This operation is **softmax**: exponentiate each score, then divide by the sum of the exponentials. Both denominators are the same, so the probabilities add to one.

Initially, set $$w=0$$. Both scores are zero; both exponentials are one; each choice receives probability `1 / (1 + 1) = 0.5`.

On this training example, we want to increase the probability assigned to <code style="white-space: pre"> mice</code>.

## Try a small change and observe the result

Increase $$w$$ from `0` to `0.1`:

$$
p(\text{mice}) = \frac{1.1052}{1.1052+1} \approx 0.5250.
$$

The actual next token now receives about 52.5% instead of 50%. For this example, the change went in a useful direction.

But a real training procedure needs one quantity it can minimize consistently across examples. We call that quantity the **loss**.

A common next-token loss takes the negative natural logarithm of the probability assigned to the actual next token:

$$
\text{loss} = -\ln p(\text{actual next token}).
$$

The logarithm is the inverse of the exponential function. Its useful behavior here is simple: assigning a tiny probability to the actual token produces a large loss. Assigning a probability near one produces a small loss.

| $$w$$ | Probability of the target <code style="white-space: pre"> mice</code> | Loss |
|---:|---:|---:|
| -0.1 | 0.4750 | 0.7444 |
| 0.0 | 0.5000 | 0.6931 |
| 0.1 | 0.5250 | 0.6444 |

![A loss curve for the two-choice example shows the current point at w equals zero and the lower loss at w equals 0.1.](/assets/img/llm-course/02-loss-curve.svg)

We can now state what learning is doing in this example: **change the parameter so the measured prediction loss decreases**. We did not write a rule saying “mice is always correct after chase.” We improved a prediction for one observed case.

## How to choose the change without trying every possibility

We could test many nearby values of every parameter. That would become impossibly expensive for a large model.

Instead, calculate the slope of loss with respect to each adjustable number. The slope says how sensitive loss is to a small change in that number. This sensitivity is called a **gradient**.

For this two-choice example with <code style="white-space: pre"> mice</code> as the target, the gradient is:

$$
\frac{\partial\,\text{loss}}{\partial w}=p(\text{mice})-1.
$$

At $$w=0$$, that is `0.5 − 1 = −0.5`. The negative sign says that a small increase in $$w$$ lowers the loss locally.

If calculus is unfamiliar, verify the sign with the table: loss decreases as we move from `w = 0` toward `w = 0.1`. The derivative computes this local behavior directly.

An update rule called **gradient descent** subtracts a small multiple of the gradient:

$$
w_{\text{new}} = w_{\text{old}} - \eta\,\text{gradient}.
$$

The positive multiplier $$\eta$$ is the **learning rate**. Choose `0.2` for our first update:

$$
w_{\text{new}} = 0 - 0.2\times(-0.5)=0.1.
$$

We have recovered the useful change we tried earlier. Real training usually uses a more elaborate optimizer, such as Adam, which tracks additional statistics of past gradients. It still uses gradients to decide how to adjust parameters.

## Run several updates

```python
import math

w = 0.0
learning_rate = 0.2

for step in range(5):
    p_mice = math.exp(w) / (math.exp(w) + 1.0)
    loss = -math.log(p_mice)
    print(step, round(w, 4), round(p_mice, 4), round(loss, 4))
    gradient = p_mice - 1.0  # This example's target is mice.
    w = w - learning_rate * gradient

# step   w       p(mice)   loss
# 0      0.0     0.5       0.6931
# 1      0.1     0.525     0.6444
# 2      0.195   0.5486    0.6004
# 3      0.2853  0.5708    0.5606
# 4      0.3711  0.5917    0.5247
```

This intentionally repeats one example. It shows learning mechanics, but would be poor training for a general language model. A model that only practices “Cats chase mice” has no reason to answer unrelated questions well.

If a different example has <code style="white-space: pre"> dogs</code> as its target, its loss produces a different gradient. Real training combines many examples. It learns to allocate probability among the continuations found in the data rather than forcing a single continuation everywhere.

## How the error reaches an embedding row

Our predictor used one parameter directly as a score. A transformer has a much longer chain:

1. Select token rows from the embedding table.
2. Transform and mix those rows through several layers.
3. Calculate scores for possible next tokens.
4. Convert scores into probabilities and calculate loss.

Every stage depends on numbers used earlier. Suppose an embedding coordinate affects a layer output, which affects a vocabulary score, which affects the loss. Calculus can follow that chain backward to calculate the loss gradient for that coordinate.

The algorithm for doing this through a network is **backpropagation**. It applies the chain rule efficiently while reusing intermediate results. It is not a second model guessing how to fix the first one.

![The forward path uses embeddings and weights to make a prediction; the backward path carries loss gradients back to the weights and selected embedding rows.](/assets/img/llm-course/02-forward-backward.svg)

The optimizer can then update the relevant embedding coordinates along with attention weights, feed-forward weights, and output weights. This is how the numbers described as “learned” in Chapter 1 actually get changed.

The rows selected by the input lookup receive gradients through that lookup. Additional sharing, such as using the same table for output scoring, can create other gradient paths. You do not have to assume every row changes through every operation.

## Why training takes more memory than answering a prompt

To calculate gradients, the training system needs intermediate numerical results from the forward computation. It also needs gradients and any state stored by the optimizer. Some systems trade extra computation for less stored intermediate data.

When simply answering a prompt, we usually do not calculate gradients or update parameters. That use of a trained model is **inference**. It still needs memory for the weights and the current computation, but it does not need all the machinery for a training update.

A saved set of learned parameters is called a **checkpoint**. Loading a checkpoint restores the learned numbers. A new conversation ordinarily uses those numbers as they are; it does not fine-tune them after every message.

## Better predictions do not automatically mean better truth

The training target is what the data actually contains. That data can include fiction, errors, outdated facts, and conflicting accounts. A model can reduce prediction loss by learning patterns in that material.

We therefore need separate evaluation examples that were not used to adjust the model. Those can test capabilities such as factual answering, following instructions, or writing correct code. Strong performance on familiar training text alone could reflect memorization.

In later chapters, post-training will teach more useful response behavior, and external evidence can support current factual questions. Neither turns next-token loss into a guarantee of truth.

**Try it:** if our target changes to <code style="white-space: pre"> dogs</code> while $$w=0$$, which direction should the update move $$w$$?

<details markdown="1">
<summary>Show the answer</summary>

Downward. Lowering the mice score increases the probability of dogs. The loss gradient for a dogs target is $$p(\text{mice})=0.5$$, so the same update rule gives $$w=0-0.2\times0.5=-0.1$$.

</details>

---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-text-to-numbers %}) · [Next chapter]({% post_url artificial-intelligence/2026-12-11-llm-attention-worked-example %})
