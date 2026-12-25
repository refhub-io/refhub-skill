---
name: refhub
description: "route a refhub request: `paper …` drafts or reviews a paper with refhub-paper-drafter, anything else goes to refhub-skill"
argument-hint: "[paper] <what to do, e.g. list my vaults>"
disable-model-invocation: true
---
Route this refhub request.

Request: $ARGUMENTS

- If the request starts with the word `paper`, drop that word and hand the rest to the `refhub-paper-drafter` skill: read its SKILL.md and follow it. If that skill isn't installed, say so and point to https://github.com/refhub-io/refhub-paper-drafter.
- Otherwise use the `refhub-skill` skill for the whole request: read its SKILL.md first and follow it, including its rules for the `refhub` CLI and for keeping the API key out of the chat.
- If the request is empty, show briefly what refhub can do (and that `paper …` drafts or reviews a paper), then ask what to do.

If the request line above is empty or still a placeholder, take the request from the message that invoked this skill.
