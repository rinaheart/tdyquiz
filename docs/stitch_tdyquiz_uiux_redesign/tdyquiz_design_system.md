---
name: "TdyQuiz Design System"
description: "Modern, minimalist, mobile-first design system for TdyQuiz — an active-review and classroom quiz platform anchored in deep forest teal."
---

## Overview

TdyQuiz is an academic learning and quiz platform built for Vietnamese university and high school students. The interface prioritizes calm focus, effortless mobile thumb reach, and zero visual clutter so learners can move from sign-in to active study without friction.

The design blends **Minimalism** with **Modern Academic** clarity: generous negative space, crisp typographic hierarchy with full Vietnamese diacritic legibility, and tonal surface layering anchored by TdyQuiz's signature deep forest teal (`#0B5D56`).

## Colors

The palette is derived from TdyQuiz's brand teal (`#0B5D56`), balancing high-contrast dark teal primary actions (`#00443E`) with soft, paper-like neutral surfaces (`#F8FAF8`) and warm terracotta tertiary accents (`#602E19`) for streaks or highlights.

- **Primary & Primary Container:** Anchors primary actions (Google Sign-In, Start Quiz) and brand identity (`#0B5D56`).
- **Surface Hierarchy:** Uses subtle tonal steps (`surface`, `surface-container-low`, `surface-container-lowest`) to separate cards from the canvas without heavy shadows.
- **Outline & Outline Variant:** Soft teal-tinted neutrals for ghost borders and dividers.

```yaml
colors:
  brand-teal: "#0B5D56"
  light:
    primary: "#00443E"
    on-primary: "#FFFFFF"
    primary-container: "#0B5D56"
    on-primary-container: "#8ED3CA"
    secondary: "#4A635F"
    on-secondary: "#FFFFFF"
    secondary-container: "#CAE5E0"
    on-secondary-container: "#223C39"
    tertiary: "#602E19"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#7C442E"
    on-tertiary-container: "#FFB69B"
    error: "#A30E0E"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F8FAF8"
    on-background: "#191C1C"
    surface: "#F8FAF8"
    surface-dim: "#D8DBD9"
    surface-bright: "#F8FAF8"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F4F2"
    surface-container: "#ECEEED"
    surface-container-high: "#E6E9E7"
    surface-container-highest: "#E0E3E1"
    on-surface: "#191C1C"
    surface-variant: "#DAE5E2"
    on-surface-variant: "#3F4947"
    outline: "#6F7977"
    outline-variant: "#BEC9C6"
    inverse-surface: "#2D3130"
    inverse-on-surface: "#EFF1EF"
    inverse-primary: "#8ED3CA"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#8ED3CA"
    on-primary: "#003733"
    primary-container: "#0B5D56"
    on-primary-container: "#8ED3CA"
    secondary: "#B1CCC7"
    on-secondary: "#1C3532"
    secondary-container: "#354E4A"
    on-secondary-container: "#A3BEB9"
    tertiary: "#FFB59A"
    on-tertiary: "#52230F"
    tertiary-container: "#7C442E"
    on-tertiary-container: "#FFB69B"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#101413"
    on-background: "#E0E3E1"
    surface: "#101413"
    surface-dim: "#101413"
    surface-bright: "#363A39"
    surface-container-lowest: "#0B0F0E"
    surface-container-low: "#191C1C"
    surface-container: "#1D2020"
    surface-container-high: "#272B2A"
    surface-container-highest: "#323535"
    on-surface: "#E0E3E1"
    surface-variant: "#3F4947"
    on-surface-variant: "#BEC9C6"
    outline: "#899391"
    outline-variant: "#3F4947"
    inverse-surface: "#E0E3E1"
    inverse-on-surface: "#2D3130"
    inverse-primary: "#1F6962"
    shadow: "#000000"
    scrim: "#000000"
```

## Typography

**Instrument Sans** leads headlines with geometric precision and strong Vietnamese diacritic balance. **Plus Jakarta Sans** handles all body copy, button labels, and question stems for effortless reading on small mobile viewports. **Red Hat Mono** is reserved for timers, question counters, and class codes.

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Sans"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Instrument Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Instrument Sans"
    fontSize: 34px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Instrument Sans"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.35px
  headline-md:
    fontFamily: "Instrument Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.15px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.2px
```

## Layout & Spacing

Mobile-first **Fluid Grid** with `20px` horizontal safe margins on mobile (`390px`), expanding to a centered `max-w-5xl` container on desktop. All spacing steps derive from a `4px` / `8px` grid so touch targets (minimum `48px` height for primary mobile actions) align cleanly.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 20px
```

## Elevation & Depth

TdyQuiz uses **Tonal Layers** paired with **Low-Contrast Outlines** rather than heavy drop shadows. Primary cards sit on `surface-container-lowest` (`#FFFFFF`) over a `surface` (`#F8FAF8`) canvas, bordered by a `1px` ghost outline (`outline-variant` at subtle opacity) and a whisper-soft ambient shadow only on primary floating action cards.

## Shapes

Restrained, crisp academic geometry. Cards, inputs, and primary action buttons use subtle, disciplined corner radii (`8px`–`12px`) to convey trust and professionalism, reserving `rounded-full` strictly for circular avatars, icon buttons, status badges, and progress tracks.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  xl: 12px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, tactile, and restrained. Button presses and option selections respond within `100ms` so quiz interactions feel immediate, while cards or sheets entering the viewport decelerate smoothly. Honour `prefers-reduced-motion` and animate only `transform` and `opacity`.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Clear, encouraging, and academic without stiffness. Speak directly to the student ("Đăng nhập bằng Google", "Cài đặt ứng dụng") rather than using bureaucratic phrasing.
- **Capitalisation:** Sentence case for all headings, buttons, and helper text. Reserve uppercase tracking only for subtle platform footers or micro-labels.
- **Terminology:** Use "Lớp học" (classes), "Bộ đề" / "Ngân hàng câu hỏi" (question banks), and "Tài khoản Google được cấp quyền" consistently.
- **Button and action labels:** Action-oriented verb phrases (`Đăng nhập bằng Google`, `Cài đặt ứng dụng`).
- **Trust & Clarity:** Surface access requirements ("Chỉ dành cho tài khoản được giảng viên cấp quyền") concisely near the sign-in action without repeating the same explanation multiple times.

## Brand Logo, Iconography & App Shell

- **Brand Logo:** Always use the official circular app icon (`uploads/icon-512-aa6ade.png`, `w-9 h-9 rounded-full object-cover shrink-0` in headers, `w-8 h-8` in compact desktop headers) paired with `TdyQuiz` or `TdyQuiz Owner` (`font-headline text-title-lg text-light-on-surface`). Never substitute a generic icon (such as `school`) for the brand mark.
- **Icon System:** All screens use **Lucide Icons** (`lucide`, `1em` scaled via typography tokens `text-title-md`/`text-title-lg`/`text-label-lg`, `stroke-width: 2`), with slightly bolder stroke (`stroke-width="2.25"`) reserved for the active navigation tab icon.
- **Top App Bar (Mobile):** `sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant/50 px-page-margin h-16 flex items-center justify-between gap-gutter-md` with the circular brand lockup on the left and a `w-10 h-10 rounded-full bg-light-primary text-light-on-primary` initials avatar linking to Account on the right (`KÂ` for Student, `MT` for Owner). Sub-screens use a contextual header with `arrow-left` (`w-10 h-10 rounded-full`) and screen title.
- **Student Bottom Navigation (3 Tabs):** `sticky bottom-0 z-40 w-full bg-light-surface-container-lowest border-t border-light-outline-variant/60 px-gutter-md py-gutter-sm grid grid-cols-3 gap-gutter-xs` — **Tổng quan** (`layout-grid`), **Khóa học** (`book-open`), **Lịch sử** (`history`). Active tab uses a `bg-light-secondary-container text-light-primary rounded-full px-gutter-md py-gutter-xs` pill with active icon styling.
- **Owner Bottom Navigation (5 Tabs):** `sticky bottom-0 z-40 w-full bg-light-surface-container-lowest border-t border-light-outline-variant/60 px-gutter-xs py-gutter-sm grid grid-cols-5 gap-gutter-xs` — **Tổng quan** (`layout-grid`), **Accept List** (`shield-check`), **Chờ duyệt** (`user-check`), **Câu hỏi** (`help-circle`), **Thiết lập** (`sliders-horizontal`). Active tab uses a `bg-light-secondary-container text-light-primary rounded-full px-gutter-sm py-gutter-xs` pill with active icon styling.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
