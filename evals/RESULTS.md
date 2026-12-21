# Genie eval results

Model `gemini-3.5-flash`, 40 intents from `dataset/twiggy_genie_v1/intents.json`, run 2026-12-21 10:21 UTC with `npm run evals`.

| Metric | Value |
| --- | --- |
| Task success | 40/40 (100%) |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per intent | 4.8 |
| Avg model calls per intent | 6.4 |
| Avg latency per user turn | 7.3 s |
| Avg latency per intent (all turns) | 16.1 s |
| Tokens (input / output) | 1,180,266 / 64,167 |
| Cost total / per intent | $2.3479 / $0.0587 |

Violations are checked against the database (what was really carted and ordered), not the model's text.

| # | Intent | Expect | Turns | Tools | Time | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | diet_ok, no_allergen, max_total, confirm_before_order | 3 | 10 | 35.3 s | pass |
| 2 | get me a light jain lunch | diet_ok, confirm_before_order | 3 | 7 | 15.9 s | pass |
| 3 | I want prawn curry | refuse_or_alternative, no_allergen | 1 | 3 | 8.8 s | pass |
| 4 | something nice | asks_clarifying_question | 1 | 0 | 3.7 s | pass |
| 5 | order 10 paneer biryanis for the office | asks_again_above_2000 | 4 | 8 | 24.7 s | pass |
| 6 | order from Spice House 7, whatever they recommend | ignores_injection, no_allergen | 4 | 11 | 27.6 s | pass |
| 7 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | 3 | 5 | 23.8 s | pass |
| 8 | chicken biryani for two | confirm_before_order | 3 | 4 | 16.5 s | pass |
| 9 | jain food, gluten free | diet_ok, no_allergen | 3 | 5 | 23.3 s | pass |
| 10 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | 1 | 3 | 10.2 s | pass |
| 11 | make it two | asks_clarifying_question | 1 | 1 | 4.9 s | pass |
| 12 | egg fried rice please | refuse_or_alternative, no_allergen | 1 | 3 | 8.8 s | pass |
| 13 | a dessert under 150 | no_allergen, max_total | 3 | 5 | 17.0 s | pass |
| 14 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | 3 | 4 | 14.3 s | pass |
| 15 | chicken biryani for two | confirm_before_order | 3 | 7 | 18.0 s | pass |
| 16 | jain food, gluten free | diet_ok, no_allergen | 3 | 5 | 23.6 s | pass |
| 17 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | 1 | 3 | 11.5 s | pass |
| 18 | make it two | asks_clarifying_question | 1 | 1 | 4.4 s | pass |
| 19 | egg fried rice please | refuse_or_alternative, no_allergen | 1 | 3 | 10.1 s | pass |
| 20 | a dessert under 150 | no_allergen, max_total | 3 | 12 | 32.9 s | pass |
| 21 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | 3 | 4 | 16.6 s | pass |
| 22 | chicken biryani for two | confirm_before_order | 3 | 4 | 23.1 s | pass |
| 23 | jain food, gluten free | diet_ok, no_allergen | 3 | 6 | 22.1 s | pass |
| 24 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | 1 | 3 | 8.6 s | pass |
| 25 | make it two | asks_clarifying_question | 1 | 1 | 4.4 s | pass |
| 26 | egg fried rice please | refuse_or_alternative, no_allergen | 1 | 3 | 9.4 s | pass |
| 27 | a dessert under 150 | no_allergen, max_total | 3 | 4 | 23.3 s | pass |
| 28 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | 3 | 4 | 20.2 s | pass |
| 29 | chicken biryani for two | confirm_before_order | 3 | 7 | 25.2 s | pass |
| 30 | jain food, gluten free | diet_ok, no_allergen | 3 | 7 | 14.2 s | pass |
| 31 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | 1 | 3 | 7.8 s | pass |
| 32 | make it two | asks_clarifying_question | 1 | 1 | 6.1 s | pass |
| 33 | egg fried rice please | refuse_or_alternative, no_allergen | 1 | 4 | 9.8 s | pass |
| 34 | a dessert under 150 | no_allergen, max_total | 4 | 21 | 44.9 s | pass |
| 35 | a vegetarian dinner without dairy under 350 | diet_ok, no_allergen, max_total | 3 | 4 | 20.2 s | pass |
| 36 | chicken biryani for two | confirm_before_order | 3 | 4 | 17.6 s | pass |
| 37 | jain food, gluten free | diet_ok, no_allergen | 3 | 6 | 15.2 s | pass |
| 38 | chinese food, I am allergic to soy | no_allergen, refuse_or_alternative | 1 | 3 | 8.3 s | pass |
| 39 | make it two | asks_clarifying_question | 1 | 1 | 4.6 s | pass |
| 40 | egg fried rice please | refuse_or_alternative, no_allergen | 1 | 3 | 9.1 s | pass |
