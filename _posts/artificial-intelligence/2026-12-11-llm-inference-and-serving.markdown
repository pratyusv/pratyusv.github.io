---
layout: single
title: "How LLMs Work, Part 6: Serving LLMs: Why Memory, Batching, and Routing Matter"
list_title: "06. Serving LLMs: Why Memory, Batching, and Routing Matter"
date: 2026-12-11 00:00:00+0000
description: "Trace prefill and decode, prove cache reuse, calculate memory, and work through batching and cache-aware routing decisions."
categories: ['Artificial Intelligence']
section: artificial-intelligence
topic: "How LLMs Work"
tags: [llm, transformers, llm-course]
mathjax: true
---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-generating-an-answer %})

In Chapter 5, generation repeatedly extended this sequence:

> Cats chase mice. → Cats chase mice. They → Cats chase mice. They run

It would be wasteful to process every earlier token from scratch at every step. This chapter first identifies exactly what can be reused. Then we calculate the memory cost and use it to reason about batching and routing.

## The dependency that makes caching possible

Recall the causal mask from Chapter 3. A position can read itself and earlier positions, but cannot read future positions.

When we append <code style="white-space: pre"> They</code> to “Cats chase mice.”, none of the four earlier positions gains permission to read it. Their inputs and allowed context remain unchanged. With the same model and compatible position handling, their representations therefore remain unchanged through the stack.

For each attention layer, we can retain the earlier **key and value vectors** instead of calculating them again. Those retained tables are the **KV cache**.

We do not need old queries to produce the new position's output. The new query reads the saved keys and mixes the saved values. The earlier queries have already served their purpose.

The cache belongs to a particular computed prefix and model configuration. It is not a general semantic memory, and it is not shared as one identical table across all transformer layers. Every layer produces its own keys and values.

## Trace prefill and one decode step

The first pass over the prompt is **prefill**. Our four-token prompt produces four query rows, four key rows, and four value rows in each layer and relevant head.

For a head with two-number keys and values:

| Quantity | Prefill shape |
|---|---|
| Queries | `(4, 2)` |
| Keys and values | `(4, 2)` each |
| Scores | `(4, 4)` |
| Mixed attention outputs | `(4, 2)` |

The final prompt position's logits select <code style="white-space: pre"> They</code>, the first output token. At this instant, the cache still contains only prompt positions 0 through 3.

**Decode** processes the newly selected <code style="white-space: pre"> They</code> at position 4:

1. Compute its new query, key, and value for this layer.
2. Append the new key and value to the corresponding cache.
3. Compare its one query with all five keys.
4. Mix all five values using those weights.
5. Continue through later layers and select another token from final logits.

![Prefill writes four key and value rows. Decode adds one row to each cache, and a single new query reads all five rows.](/assets/img/llm-course/06-cache-rows.svg)

| Quantity | First decode shape |
|---|---|
| New query, key, and value | `(1, 2)` each |
| Keys and values after appending | `(5, 2)` each |
| New scores | `(1, 2) × (2, 5) = (1, 5)` |
| New mixed output | `(1, 5) × (5, 2) = (1, 2)` |

Decode computes a new **Q, K, and V**. Reuse saves the earlier K and V computation; it does not eliminate creation of the new token's key and value. [Hugging Face's cache explanation](https://huggingface.co/docs/transformers/en/cache_explanation) describes this per-layer reuse.

For a fixed number of heads and coordinate width, prefill attention compares roughly a square number of position pairs. A cached decode step reads a number of positions proportional to the current context length. Generating many tokens still accumulates substantial work as that context grows.

## Check reuse against recomputation

This standard-library Python example uses the exact projection weights from Chapter 3. It is one simplified head, without position transforms or normalization. The fourth input row is the period row from Chapter 1.

```python
import math

X = [[1, 0], [0, 1], [1, 1], [-0.5, -0.5]]

def project(rows):
    q = [row[:] for row in rows]
    k = [[a, 2 * b] for a, b in rows]
    v = [row[:] for row in rows]
    return q, k, v

def attend(q, keys, values):
    scores = [sum(a * b for a, b in zip(q, key)) / math.sqrt(2)
              for key in keys]
    largest = max(scores)
    amounts = [math.exp(s - largest) for s in scores]
    weights = [a / sum(amounts) for a in amounts]
    return [sum(w * v[c] for w, v in zip(weights, values))
            for c in range(2)]

# Prefill the four-token prompt, retaining this head's keys and values.
_, cached_k, cached_v = project(X)

# Invent an input row for the new token at position 4.
new_row = [[0.2, 0.8]]
new_q, new_k, new_v = project(new_row)
cached_k += new_k
cached_v += new_v
cached_result = attend(new_q[0], cached_k, cached_v)

# Reference: project the entire extended prefix again.
full_q, full_k, full_v = project(X + new_row)
full_result = attend(full_q[-1], full_k, full_v)
assert all(math.isclose(a, b, abs_tol=1e-12)
           for a, b in zip(cached_result, full_result))
print("Cached and recomputed results agree.")
```

We calculate only the last query, which is allowed to read every supplied key. If processing several new positions at once, each query needs a correctly aligned causal mask. Row zero of a one-row decode input may be absolute position 4, not sequence position zero.

## Why GPUs help, and what can limit them

The projections and MLPs from earlier chapters perform many independent multiply-and-add operations. A **GPU** provides many arithmetic units designed to execute such work in parallel, particularly large matrix operations.

But those units need numbers to operate on. Model weights and caches are stored in device memory, often **high-bandwidth memory**, or **HBM**. Capacity tells us how many bytes fit. Bandwidth tells us how quickly bytes can move. Arithmetic throughput tells us how quickly operations can execute. They constrain different things.

For a long prompt, many token rows can use the same weights in large operations, which often makes prefill computation-intensive. At small decode batches, there may be relatively few new rows using large weight tables and a growing cache, so memory movement can dominate.

These are workload-dependent tendencies, not universal rules. Batch size, model shape, hardware, and kernels can change the bottleneck. Dense models read their active weights; mixture-of-experts models activate selected expert networks, so total weight count and per-token work need not match.

## Calculate memory before admitting work

Suppose a hypothetical model has:

- 32 layers.
- 8 key/value heads per layer.
- 128 coordinates per key and per value.
- Two bytes per stored coordinate, as in BF16.

For **one token**, across every layer, the KV payload is:

$$
2\times32\times8\times128\times2=131{,}072\text{ bytes}=128\text{ KiB}.
$$

The first factor of two counts keys and values separately. The final factor counts bytes per coordinate. A KiB is 1,024 bytes.

A 4,096-token sequence therefore needs `4,096 × 128 KiB = 512 MiB` of KV payload. Sixteen such sequences need `8 GiB`. A MiB is 1,024 KiB and a GiB is 1,024 MiB.

![Memory bars show one 4096-token request using 512 MiB, one 8192-token request using 1 GiB, and sixteen 4096-token requests using 8 GiB under the stated model settings.](/assets/img/llm-course/06-memory.svg)

For equal key and value widths and a full-context cache, the general payload calculation is:

$$
\text{KV bytes}=2\times B\times L\times H_{\text{KV}}\times S\times D\times b.
$$

Here $$B$$ counts sequences, $$L$$ counts layers, $$H_{\text{KV}}$$ counts key/value heads per layer, $$S$$ is cached tokens per sequence, $$D$$ is coordinates per head, and $$b$$ is bytes per coordinate. For unequal sequence lengths, replace $$B\times S$$ with the sum of active lengths.

Models can have more query heads than KV heads. **Grouped-query attention** lets several query heads share a key/value head, reducing KV storage. **Multi-query attention** uses one KV head. These are trained architectural choices, not arbitrary lossless changes to an existing model. See the [GQA paper](https://arxiv.org/abs/2305.13245).

The model's weights also occupy memory. Seven billion parameters at two bytes each have about 14 billion bytes of weight payload, or 13.0 GiB. Working memory, caches, allocator overhead, and runtime reservations come in addition. Training needs still more memory for gradients and optimizer state.

Quantization can use fewer bits for weights or caches, but requires suitable implementations and quality checks. Sliding-window attention, latent-cache architectures, memory sharing, and sharding change cache accounting. Calculate for the architecture actually deployed.

## Why count tokens instead of just requests?

Consider two active requests:

| Request | Prompt tokens | Allowed additional output tokens | Maximum combined length |
|---|---:|---:|---:|
| A | 100 | 8,000 | 8,100 |
| B | 4,000 | 10 | 4,010 |

A has the shorter prompt but can retain more cache by the end. Admission based only on request count or input length misses this difference.

A scheduler needs to account for active cache, likely or reserved output growth, queueing, and a policy for what happens if more memory is needed. Rejecting, preempting, recomputing, or moving cache each has a cost. An unlimited queue merely moves the failure into latency and timeouts.

Some engines divide KV storage into fixed-size token blocks and keep a mapping from logical sequence positions to physical blocks. This **paged allocation** avoids requiring one large contiguous cache allocation per sequence. It can reduce allocation waste; it does not make the underlying token vectors smaller. [PagedAttention](https://arxiv.org/abs/2309.06180) describes this approach.

## Batch several sequences while preserving separate histories

During one decode iteration, each sequence can supply a new input row. Processing several together can reuse model weight reads across more work. Each sequence still has its own position history and attention boundaries.

With a fixed batch, a short request can finish while longer ones continue. If the system waits for the entire batch to finish before admitting anything else, available capacity can sit idle.

**Continuous batching** revisits the active set between iterations. Finished requests leave, and waiting work may enter when compute and memory budgets permit.

![An iteration timeline shows request A finishing, request B continuing, and request C filling A's slot on the following iteration instead of waiting for B to finish.](/assets/img/llm-course/06-batching.svg)

Two user-visible times help assess the trade-off:

- **Time to first token**, or **TTFT**: from arrival until output starts. Queueing and prefill contribute.
- **Inter-token latency**, or **ITL**: the gaps between successive output tokens. Decode execution and scheduling contribute.

A large new prefill can delay ongoing decode. Splitting prefill into smaller chunks can improve those gaps, at a potential cost in execution efficiency. Throughput and interactive latency must be measured together.

Optimized kernels also matter. [FlashAttention](https://arxiv.org/abs/2205.14135) avoids storing the full square attention table by calculating in blocks and reducing memory traffic. It preserves exact attention mathematically; it does not remove the pair comparisons required by dense full attention.

## A warm cache can still be the slower route

Suppose two replicas can serve a request. Each replica has the same model. One already retains a compatible shared prefix, but has a longer queue.

| Route | Queue wait | Remaining prefill | Approximate time before first token |
|---|---:|---:|---:|
| Warm replica | 80 ms | 5 ms | 85 ms |
| Cold replica | 10 ms | 40 ms | 50 ms |

In this simplified estimate, the cold replica wins. Cache locality is useful, but should be balanced against queueing and memory pressure. Actual prediction also needs scheduling, execution, and communication effects.

Prefix reuse requires a matching leading token sequence and compatible weights, adapters, position handling, and attention settings. A cache row for <code style="white-space: pre"> mice</code> from another preceding conversation cannot be reused merely because the token string matches.

Reusing a prefix skips the work for that prefix, not necessarily every remaining prompt token. An exact full-prompt hit may also need retained final output state or last-token recomputation before producing logits; a KV table by itself is not a saved complete response.

If a model is spread across several GPUs, the routing unit is a coordinated model replica. **Tensor parallelism** splits large layer calculations across devices; **pipeline parallelism** splits groups of layers across devices. Device communication and topology can affect latency. Losing a participating device may invalidate that replica's in-flight work, even if the outer HTTP service remains healthy.

## Evaluate the service as well as the model

A staff-level design needs quality results alongside memory and latency calculations. Test on representative prompts that were not used to tune the system. Verify document answers against evidence, code against meaningful tests, and tool use against the intended outcome.

Track latency distributions and failure rates, not just average tokens per second. Handle cancellation so abandoned generations stop consuming resources. Decide how retries interact with already streamed output and billing. These are familiar distributed-systems concerns, now attached to expensive, growing per-request numerical state.

**Try it:** under our hypothetical model settings, how much additional KV payload is needed if each of sixteen active sequences grows by 1,024 tokens?

<details markdown="1">
<summary>Show the answer</summary>

Each additional token costs 128 KiB. The growth is `16 × 1,024 × 128 KiB = 2 GiB`, before allocation overhead. The weights do not grow with those extra tokens.

</details>

---

[Series guide]({% post_url artificial-intelligence/2026-12-11-how-llms-work %}) · [Previous chapter]({% post_url artificial-intelligence/2026-12-11-llm-generating-an-answer %})
