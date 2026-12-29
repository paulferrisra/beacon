---
name: grocery
description: >
  Use this skill when working with Beacon shopping lists, planning a shop,
  checking Willys prices and offers, or filling the Willys basket.
triggers:
  - beacon grocery
  - grocery list
  - shopping list
  - add to the list
  - check off item
  - beacon list
---

# Beacon Grocery Lists

## Overview

Beacon has its own lists and also shows Home Assistant to-do (`todo.*`) lists, which include AnyList lists exposed as `todo.anylist_*`. The list tools work on both.

## Tools

There are six list tools. All take `list_name`.

| Tool | Extra input | What it does |
|------|-------------|--------------|
| `beacon_add_list_item` | `item` | Adds an item |
| `beacon_get_list_items` | — | Returns `{ entity_id, items }` with every item on the list |
| `beacon_check_item` | `item` | Marks the item completed |
| `beacon_uncheck_item` | `item` | Marks it as needs_action again |
| `beacon_update_list_item` | `item`, `text` | Changes the text. The amount is part of it: `Milk, 8` |
| `beacon_remove_list_item` | `item` | Takes it off without counting it as bought |

And four for planning a shop:

| Tool | What it does |
|------|--------------|
| `beacon_get_shopping` | The list, notes on how the family buys things, past shops, and the coming dinners' ingredients |
| `beacon_set_shopping_note` | Remembers how the family buys something |
| `beacon_willys_search` | Willys products, prices and offers. Search in Swedish |
| `beacon_willys_fill_basket` | Fills the Willys basket after a person says yes. Never checks out |

### Planning a shop

1. Call `beacon_get_shopping`, and follow the notes. "Milk" with the note "Oat, long-life" is long-life oat milk.
2. Search Willys for the items where price or an offer matters.
3. Suggest more than the list says only when all of these hold: it's on offer, it keeps until it would be used (`about_every_days`, `usual_amount`), it's within the note's stock-up limit, and it's within the offer's own limit. Round to what the offer needs: with "4 för 50,00", 6 becomes 8.
4. Show the products, amounts and the reason for each change. After a yes, change the list text and fill the basket.
5. When a person tells you how they buy something, save it with `beacon_set_shopping_note`.

### Choosing the list

`shopping` or `grocery` is the list Beacon shops from. Other names match Beacon's own lists first, then Home Assistant's. Use the entity ID (`todo.shopping_list`) to be sure of a Home Assistant list. Unavailable lists are ignored. If nothing matches, the error lists the available list names, so read it and retry with one of them.

If the family has more than one list (for example "Grocery" and "Costco"), ask which one they mean before adding.

### Checking items off

`item` is the item's text as it appears on the list, or its `uid`. Checking an item off counts it as bought today. Call `beacon_get_list_items` first when you are not sure of the spelling.

## Example

```
beacon_add_list_item
  list_name: "grocery"
  item: "Milk"

beacon_get_list_items
  list_name: "grocery"
```

## What these tools do not cover

- **Grocy.** Beacon can show a Grocy list and Grocy dashboard cards, but it writes to Grocy through its own Home Assistant Grocy services, not the to-do services. There is no MCP tool for the Grocy list, the expiring-products card, or the low-stock card.
- **Recipes and meal ingredients.** "Add ingredients to grocery list" is a button in the Beacon app. There is no MCP tool for it. Add each ingredient with `beacon_add_list_item` instead.
- **Magic Import.** Adding items from a photo, PDF, or pasted text is done in the Beacon app, not through MCP. Magic Import is processed by your Home Assistant conversation/AI Task agent.

Voice: the voice API (`POST /beacon-action/voice`) also understands `add <item> to <list>` and `mark <item> as done`, with no LLM needed. See the AI Integration reference.

## Docs

- [Grocery](https://beaconfamily.app/docs/features/grocery/)
- [AI Integration](https://beaconfamily.app/docs/reference/ai-integration/)
