---
layout: single
comments: true
title: "Two Pointers: In-Place Updates and Sorted Searches"
date: 2025-11-02 08:00:00-0400
categories: [LeetCode]
description: "Practice two-pointer techniques through in-place updates, palindrome checks, pair searches, and area maximization."
last_modified_at: 2026-12-11
redirect_from:
  - /blog/2025/two-pointers-ii/
---

Practice two-pointer techniques through in-place updates, palindrome checks, pair searches, and area maximization.

## [Move Zeroes](https://leetcode.com/problems/move-zeroes/)

**Mental Model:**

The core idea is **compaction** — imagine sliding all non-zero elements to the left, preserving their order, and filling the rest with zeros.
Two pointers achieve this efficiently:
- `insertPos` — where the next non-zero should go.
- `i` — current scanner.

As we scan, we copy non-zeros to the front and fill the rest with zeros later.
This pattern is known as the **"in-place stable partition"**.


**C++ Solution:**

```cpp
class Solution {
public:
    void moveZeroes(vector<int>& nums) {

        int insertPos = 0;

        for(int i = 0; i < nums.size(); i++) {
            if (nums[i] != 0) {
                nums[insertPos++] = nums[i];
            }
        }

        for (int i = insertPos; i < nums.size(); i++) {
            nums[i] = 0;
        }

    }
};
```

**Revision Tip:**

- When asked to “rearrange elements without extra space,” think compaction pattern: move valid elements forward, then fill the rest.
- Similar pattern: “remove element,” “sort colors,” and “partition array.”

---

## [Remove Duplicates from Sorted Array](https://leetcode.com/problems/remove-duplicates-from-sorted-array/)

**Mental Model:**

- Since the array is sorted, duplicates are consecutive.
- We can use **slow and fast pointers**:
    * i — explores new elements (fast).
    * insertPos — next unique element position (slow).

- Every time a new unique value appears, copy it to insertPos.
- Think of it as **“writing unique elements as you go”**.

**C++ solution**

```cpp
class Solution {
public:
    int removeDuplicates(vector<int>& nums) {
        int insertPos = 0;

        int i = 0;
        int size = nums.size();

        while (i < size) {
            nums[insertPos++] = nums[i];

            int current = nums[i];

            while( i < size && nums[i] == current) {
                i++;
            }
        }

        return insertPos;

    }
};
```

**Revision Tip**

* For sorted arrays, duplicates are local — no need for maps or sets.
* The slow-fast pointer trick generalizes to “remove duplicates,” “compress sequences,” and “merge intervals.”
* If an operation says “modify array in place,” always look for a write pointer

----


## [Valid Palindrome](https://leetcode.com/problems/valid-palindrome/)


**Mental Model:**
- This is a **two-direction scan problem** — we check characters symmetrically from both ends.
- The challenge is handling noise (non-alphanumeric characters).
- Two pointers — one from start, one from end — move inward, skipping irrelevant chars and comparing meaningful ones.
- It’s a clean example of combining two-pointer traversal + conditional skipping.

**C++ Solution:**

```cpp
class Solution {
public:
    bool isPalindrome(string s) {
        int size = s.size();
        int i = 0;
        int j = size - 1;

        while (i < j) {
            while(i < j && !std::isalnum(s[i])) {
                i++;
            }

            while(i < j && !std::isalnum(s[j])) {
                j--;
            }

            if (std::tolower(s[i]) != std::tolower(s[j])) {
                return false;
            }

            i++;
            j--;
        }

        return true;
    }
};
```


**Revision Tip:**

- Use two pointers when you need mirrored comparisons.
- Common pattern for string and array validation problems.
- When you see “ignore certain characters,” think skip + compare inward.

---

## [3Sum](https://leetcode.com/problems/3sum/)

**Mental Model:**

* This is an evolution of the **pair-sum** problem.
* We fix one element (`nums[i]`) and use **two pointers** (`left`, `right`) to find pairs that complete the target `0 - nums[i]`.
* The key trick is to **sort the array first** — so duplicates are adjacent and the search becomes ordered.

Flow:
1. Sort the array.
2. Iterate through each element `i`.
3. Use two pointers from both ends of the remaining array to find complement pairs.
4. Skip duplicates carefully to avoid redundant triplets.

Think of it as:
*  *Fix one → find two using “move inward” pointers.*

**C++ Solution:**

```cpp
class Solution {
public:
    vector<vector<int>> threeSum(vector<int>& nums) {
        sort(nums.begin(), nums.end());
        vector<vector<int>> res;
        int n = nums.size();

        for (int i = 0; i < n; i++) {
            if (i > 0 && nums[i] == nums[i - 1]) continue; // skip duplicates

            int left = i + 1, right = n - 1;
            int target = -nums[i];

            while (left < right) {
                int sum = nums[left] + nums[right];
                if (sum == target) {
                    res.push_back({nums[i], nums[left], nums[right]});
                    while (left < right && nums[left] == nums[left + 1]) left++;
                    while (left < right && nums[right] == nums[right - 1]) right--;
                    left++; right--;
                } else if (sum < target) {
                    left++;
                } else {
                    right--;
                }
            }
        }
        return res;
    }
};
```


**Revision Tip:**

- Always sort first — it enables ordered pointer movement and easy duplicate handling.
- If you see a “find triplet/pair that sums to X” → think “fix one + two-pointer scan.”
- Two pointers here are guided by sum comparison, not just traversal.

---


## [Container With Most Water](https://leetcode.com/problems/container-with-most-water/description/)

**Mental Model:**
- You have vertical lines on the x-axis. The area is defined by width * min(height[left], height[right]).
- The naive approach is O(n²), but the two-pointer approach optimizes it:
    - Start with two ends (left, right).
    - Compute the current area.
    - Move the pointer pointing to the shorter line, because the limiting height can only increase by moving that one.

This is a classic case of:
- “Shrink search space intelligently while maintaining the possibility of a larger area.”

```cpp
class Solution {
public:
    int maxArea(vector<int>& height) {
        int left = 0;
        int right = height.size() - 1;

        int maxArea = INT_MIN;

        while (left < right) {
            maxArea = max(maxArea, ((right - left) * min(height[left], height[right])));

            if (height[left] < height[right]) { left++; }
            else {right--; }
        }

        return maxArea;
    }
};
```

**Revision Tip:**
- The core pattern: move the limiting pointer.
- Think in terms of “what can increase the result next.”
- This idea generalizes to problems like “trap rain water,” “minimum window,” etc.
