---
layout: single
comments: true
title: "Sliding Windows: Fixed Windows and Minimum Substrings"
date: 2025-11-02 08:00:00-0400
categories: [LeetCode]
description: "Practice fixed-size and variable-size windows, from running sums to frequency matching and minimum covering substrings."
last_modified_at: 2026-12-11
redirect_from:
  - /blog/2025/sliding-window-ii/
---

Practice fixed-size and variable-size windows, from running sums to frequency matching and minimum covering substrings.

## [Maximum Average Subarray I](https://leetcode.com/problems/maximum-average-subarray-i/)

**Mental Model:**

The fixed-size sliding window is an evolution of two pointers when you know the window length (here, `k`).
Instead of recalculating sums repeatedly, you maintain a **running sum** of the last `k` elements — add the new one, remove the oldest.
This converts an O(n*k) brute force into O(n).

Think of it as **“window sum that slides forward by one step at a time.”**

**C++ Solution:**

```cpp
class Solution {
public:
    double findMaxAverage(vector<int>& nums, int k) {
        double maxSum = -1e9;
        double runningSum = 0;

        for (int i = 0; i < k; i++) { runningSum += nums[i]; }

        maxSum = runningSum;
        for (int i = k; i < nums.size(); i++) {
            runningSum = runningSum - nums[i-k] + nums[i];
            maxSum = max(maxSum, runningSum);
        }

        return maxSum/k;

    }
};
```

**Revision Tip:**

* Use prefix + difference thinking: you only need to adjust what enters/leaves the window.
* Common for problems with “fixed-size subarray” or “average/sum over k elements.”
* If the window size is known and constant → think fixed window.


-----


## [Longest Substring Without Repeating Characters](https://leetcode.com/problems/longest-substring-without-repeating-characters/description/)

**Mental Model:**

This is the variable-size window version.
We expand the window until we hit a duplicate, then shrink from the left until the substring is unique again.
A hash map tracks the last seen index of characters.

Think of it as a rubber band: stretch to include new characters, contract when invalid.

**C++ Solution:**

```cpp
class Solution {
public:
    int lengthOfLongestSubstring(string s) {

        int size = s.size();
        std::unordered_map<char, int> lastIndex;

        int longestSubString = 0;
        int front = 0;

        for (int end = 0; end < size; end++) {
            char ch = s[end];
            if (lastIndex.find(ch) != lastIndex.end()) {
                front = max(front, lastIndex[ch] + 1);
            }

            lastIndex[ch] = end;
            longestSubString = max(longestSubString, end - front + 1);
        }


        return longestSubString;

    }
};
```

**Revision Tip:**

* The window expands with i, shrinks by updating start.
* For string problems involving “unique” or “distinct” characters, use a map to track last seen positions.
* Think of sliding window as a dynamic region that grows or shrinks based on constraints.

---

## [Permutation in String](https://leetcode.com/problems/permutation-in-string/)

**Mental Model:**
We need to check if any substring of `s2` is a **permutation of `s1`**.
This means both substrings must have the **same frequency of characters**.

We use:
- Two frequency arrays (or maps) of size 26.
- A **fixed window** the size of `s1`.
- Slide the window one character at a time, updating frequencies.

Instead of re-counting the entire substring each time, maintain a running count — **add the new char, remove the old one**.
If the frequency matches at any point, we found a permutation.

**C++ Solution:**

```cpp
class Solution {
public:
    bool checkInclusion(string s1, string s2) {

        if (s1.size() > s2.size()) {
            return false;
        }

        std::vector<int> targetFreq(26, 0), windowFreq(26, 0);

        for (int i = 0; i < s1.size(); i++) {
            targetFreq[s1[i] - 'a']++;
        }

        for (int i = 0; i < s1.size(); i++) {
            windowFreq[s2[i] - 'a']++;
        }

        if (windowFreq == targetFreq) {
            return true;
        }

        for (int i = s1.size(); i < s2.size(); i++) {
            windowFreq[s2[i] - 'a']++;
            windowFreq[s2[i- s1.size()] - 'a']--;

            if (windowFreq == targetFreq) {
                return true;
            }
        }

        return false;
    }
};
```

**Revision Tip:**
* Fixed window → update counts incrementally.
* When a problem says “find an anagram/permutation,” think frequency map comparison.
* For alphabets, `vector<int>(26)` is faster than `unordered_map`.

---


## [Minimum Window Substring](https://leetcode.com/problems/minimum-window-substring/description/)

**Mental Model:**

* We need the smallest window in s that contains all characters of t (including duplicates).
* This is a variable-size sliding window problem where validity depends on count satisfaction.

Strategy:
1. Keep two maps — need (from t) and window (from current substring).
2. Expand the right pointer until the window is valid (all required characters included).
3. Then shrink from the left to minimize the window while it remains valid.

Think of it as:
*“Expand to make valid, shrink to make minimal.”*

**C++ Solution:**

```cpp
class Solution {
public:
    string minWindow(string s, string t) {
        std::unordered_map<char, int> targetFreq, windowFreq;

        int left = 0, right = 0;
        int minLeft = 0, minWindowLen = INT_MAX;

        for (int i = 0; i < t.size(); i++) {
            targetFreq[t[i]]++;
        }

        int required = targetFreq.size();
        int formed = 0;

        while (right < s.size()) {
            char ch = s[right];
            windowFreq[ch]++;

            if (targetFreq.find(ch) != targetFreq.end() && targetFreq[ch] == windowFreq[ch]) {
                formed++;
            }

            while(formed == required) {
                if (right - left + 1 < minWindowLen) {
                    minWindowLen = right - left + 1;
                    minLeft = left;
                }

                char leftChar = s[left];
                windowFreq[leftChar]--;

                if (targetFreq.find(leftChar) != targetFreq.end() && windowFreq[leftChar] < targetFreq[leftChar]) {
                    formed--;
                }

                left++;
            }

            right++;
        }

        return (minWindowLen == INT_MAX) ? "" : s.substr(minLeft, minWindowLen);

    }
};
```

**Revision Tip:**

* For “minimum window” or “contain all characters” → expand until valid, shrink until invalid.
* Track how many characters match rather than all counts — this avoids O(26) comparisons per step.
* Recognize the valid window pattern: maintain counts, update conditionally.
