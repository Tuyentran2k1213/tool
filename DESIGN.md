---
version: alpha
name: Kênh Studio
description: Vietnamese editorial operations workspace
colors:
  ink: "#192820"
  secondary: "#4c5d53"
  canvas: "#f5f7f3"
  paper: "#ffffff"
  accent: "#c5ef69"
  forest: "#255b42"
  border: "#d6dfd6"
  danger: "#963b39"
typography:
  title:
    fontFamily: DM Sans
    fontSize: 2.25rem
    fontWeight: 700
  body:
    fontFamily: DM Sans
    fontSize: 1rem
    lineHeight: 1.5
rounded:
  small: 6px
  medium: 12px
spacing:
  compact: 8px
  base: 16px
  section: 32px
components:
  primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.ink}"
    rounded: "{rounded.small}"
---
## Overview

A daylight editorial desk for Vietnamese publishers. A dark forest navigation rail anchors a light working surface. The current date and next editing action receive the strongest emphasis.

## Colors

Use forest for navigation and headings, citron for the main action, and pale green for the selected day. Show every operational state as text. Preserve contrast for small labels.

## Typography

The font stack prefers DM Sans and uses system fonts locally. All forms and dates accommodate Vietnamese accents. Use tabular numerals for times and counts.

## Layout

A persistent rail on large screens becomes a keyboard-accessible side menu on narrow screens. Week navigation, composition and account selection remain usable on phones. Tables scroll inside their own region. Dialogs adapt to viewport height.

## Elevation & Depth

Fine rules distinguish adjacent panels. The overlay and notification are the only floating surfaces.

## Shapes

Use modest corner radii for controls. Shared app marks and monochrome navigation icons establish identity. Filled buttons appear only for the main action.

## Motion

Respect reduced motion and focus preferences. Do not shift keyboard focus when polling updates.

## Voice & Content Strategy

Use direct Vietnamese action verbs. Describe the actual state of a post, including handoff and confirmation. Show setup and network errors at the point of action. Never echo secrets after submission.

## Components

Calendar navigation includes an accessible day picker. Account forms group public configuration separately from write-only credentials. The composer keeps account and format selection visible before scheduling.

## Implementation references

- The token structure follows [Google DESIGN.md](https://github.com/google-labs-code/design.md).
- Focused composition, error recovery and short UI copy apply the review guidance from [Impeccable](https://github.com/pbakaus/impeccable).
- Keyboard focus, mobile controls, table overflow and contrast checks follow [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill).
