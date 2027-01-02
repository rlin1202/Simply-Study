# Simply Study — Design System & UI Contract

Binding UI and accessibility contract for the whole app (Next.js 16.2+ App Router, TypeScript, Tailwind CSS v4, `shadcn/ui`, `lucide-react`, `next-themes`). Every rule below is verifiable in PR review. Do not add extra UI frameworks or state libraries.

---

## 1. Semantic Color Tokens (`app/globals.css`)
- Style exclusively via semantic Tailwind utilities mapped in `app/globals.css` with `@theme inline` and `next-themes` (`attribute="class"`, `defaultTheme="system"`, `enableSystem`, `suppressHydrationWarning` on `<html>`).
- **Forbidden** in `app/` and `components/`: raw hex/RGB literals and default Tailwind palette classes (e.g., `bg-blue-500`, `text-gray-400`).
- **Interactive border rule:** `--border` is for decorative card outlines/dividers only. Every interactive control (`Input`, `Textarea`, `Select`, `Checkbox`, outline `Button`) **must** use `border-input` (at least 3.5:1 on every surface below; WCAG 1.4.11 asks for 3:1).
- **Color-independent cues (WCAG 1.4.1):** Never convey state by color alone; always pair semantic color with text or a 14px `lucide-react` icon.

```css
/* app/globals.css — locked semantic token contract */
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
@custom-variant dark (&:is(.dark *));

:root {
  --background: #FFFFFF;           --foreground: #262124;
  --card: #FFFFFF;                 --card-foreground: #262124;
  --popover: #FFFFFF;              --popover-foreground: #262124;
  --secondary: #F8F5F5;            --secondary-foreground: #262124;
  --muted: #F8F5F5;                --muted-foreground: #665D62;
  --accent: #EFE9EA;               --accent-foreground: #262124;
  --primary: #A8326F;              --primary-foreground: #FFFFFF;
  --highlight: #FBEAF2;            /* Today. Text on it: foreground, muted or primary */
  --destructive: #A62A12;          --destructive-foreground: #FFFFFF;
  --border: #EAE4E5;               /* Decorative hairlines only */
  --input: #83797E;                /* Interactive control borders */
  --ring: #A8326F;                 /* Focus rings */
  --sidebar: #F8F5F5;
  --status-success: #1A7F37;       --status-success-bg: #DAFBE1;
  --status-warning: #8A5300;       --status-warning-bg: #FFF8C5;
  --status-danger: #A62A12;        --status-danger-bg: #FDEAE4;
  --status-info: #0969DA;          --status-info-bg: #DDF4FF;
  --radius: 0.75rem;               /* 12px default */
  /* Fills of the illustrated icons, the same in both themes. Never for text or controls. */
  --art-coral: #F0957A; --art-coral-dark: #8C2F1C; --art-cream: #FFE1A6;
  --art-green: #3F9C86; --art-green-dark: #1D5F50; --art-green-light: #F3FBF8;
  --art-blue: #3D5BC9; --art-blue-dark: #1F3283; --art-blue-medium: #8FA2E4;
  --art-blue-light: #E8EDFB; --art-yellow: #F2BE4B; --art-yellow-dark: #A86A08;
  --art-purple: #7B5AA6; --art-purple-light: #F5EFFB;
  --art-pink: #A8326F; --art-pink-dark: #7F2152; --art-pink-light: #FBC9DC;
  --art-white: #FFFFFF;
  /* The desk on the landing page, and the color block of each tool. The text on the wall, Focus
     and Notes is `foreground`. On the other blocks it is `feature-foreground`. */
  --desk-wall: #FFE1A6; --desk-light: #FFF1CF; --desk-wood: #8C2F1C; --desk-edge: #B4513A;
  --feature-calendar: #18265F; --feature-tasks: #17493E; --feature-journal: #5E4185;
  --feature-focus: #F0957A; --feature-notes: #FFE1A6; --feature-foreground: #FFFFFF;
  /* The Journal's book. `journal` is for text and chosen faces, `journal-edge` for the outline of a
     face, and the others are decoration. */
  --journal: #5E4185; --journal-edge: #7B5AA6; --journal-soft: #F5EFFB; --journal-line: #E3D8EE;
  --journal-cover: #7B5AA6; --journal-fold: #E4DCEC;
  /* The text on a tag with its own color, and the edges of the color picker's handles. Black and white
     in both themes, because only they are readable on every color. */
  --tag-ink-dark: #000000; --tag-ink-light: #FFFFFF;
  /* The color picker. White to the left and black to the bottom, over the hue. */
  --picker-shades: linear-gradient(to top, #000000, transparent), linear-gradient(to right, #FFFFFF, transparent);
  --picker-hues: linear-gradient(to right, #FF0000, #FFFF00, #00FF00, #00FFFF, #0000FF, #FF00FF, #FF0000);
}

.dark {
  --background: #1A161D;           --foreground: #F4EFF1;
  --card: #1A161D;                 --card-foreground: #F4EFF1;
  --popover: #25202A;              --popover-foreground: #F4EFF1;
  --secondary: #25202A;            --secondary-foreground: #F4EFF1;
  --muted: #25202A;                --muted-foreground: #B0A5AA;
  --accent: #322B38;               --accent-foreground: #F4EFF1;
  --primary: #F29AC4;              --primary-foreground: #33101F;
  --highlight: #432640;
  --destructive: #FFA48C;          --destructive-foreground: #431D14;
  --border: #38313F;               /* Decorative hairlines only */
  --input: #8D8086;                /* Interactive control borders */
  --ring: #F29AC4;                 /* Focus rings */
  --sidebar: #141117;
  --status-success: #3FB950;       --status-success-bg: #12261E;
  --status-warning: #E3B341;       --status-warning-bg: #2B210B;
  --status-danger: #FFA48C;        --status-danger-bg: #431D14;
  --status-info: #58A6FF;          --status-info-bg: #12243B;
  --desk-wall: #2B2131; --desk-light: #54412F; --desk-wood: #5B2116; --desk-edge: #7A3324;
  --feature-calendar: #18265F; --feature-tasks: #17493E; --feature-journal: #503774;
  --feature-focus: #6B2E20; --feature-notes: #513C14; --feature-foreground: #FFFFFF;
  --journal: #C9B3E6; --journal-edge: #A98BD0; --journal-soft: #2A2138; --journal-line: #342B44;
  --journal-cover: #503774; --journal-fold: #0F0C12;
}

/* The illustrated view. The evening is also what the dark theme shows at any time of day. */
[data-scene] {
  --scene-sky-top: #2A2A5E; --scene-sky-middle: #7E4A82; --scene-sky-bottom: #F5A79B;
  --scene-light: #FFE9B8; --scene-hill-back: #6B4F84; --scene-hill-middle: #43407A;
  --scene-hill-front: #2A2F63; --scene-tree: #1C2350; --scene-trunk: #141A3C;
  --scene-roof: #1C2350; --scene-wall: #5B4A86; --scene-window: #FFD27A;
  --scene-door: #2E2657; --scene-foreground: #FFFFFF;
}

html:not(.dark) [data-scene="morning"] {
  --scene-sky-top: #FBD3C0; --scene-sky-middle: #FCE3CF; --scene-sky-bottom: #FFF1DC;
  --scene-light: #F7A94B; --scene-hill-back: #E9A9A0; --scene-hill-middle: #C77E8E;
  --scene-hill-front: #8E5378; --scene-tree: #5B3358; --scene-trunk: #3F2340;
  --scene-roof: #7A3558; --scene-wall: #F6E3D3; --scene-window: #F2B04E;
  --scene-door: #5B2A45; --scene-foreground: #3B2036;
}

html:not(.dark) [data-scene="afternoon"] {
  --scene-sky-top: #A9D3EA; --scene-sky-middle: #CBE5F0; --scene-sky-bottom: #F3EBDD;
  --scene-light: #FFD76A; --scene-hill-back: #9CC3B0; --scene-hill-middle: #6FA58F;
  --scene-hill-front: #3F7D6C; --scene-tree: #24574C; --scene-trunk: #4A3428;
  --scene-roof: #A8503F; --scene-wall: #FBF1E2; --scene-window: #7FB5D6;
  --scene-door: #6B3B2A; --scene-foreground: #1D2F45;
}

@theme inline {
  --color-background: var(--background); --color-foreground: var(--foreground);
  --color-card: var(--card); --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover); --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary); --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary); --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted); --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent); --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive); --color-destructive-foreground: var(--destructive-foreground);
  --color-border: var(--border); --color-input: var(--input); --color-ring: var(--ring);
  --color-status-success: var(--status-success); --color-status-success-bg: var(--status-success-bg);
  --color-status-warning: var(--status-warning); --color-status-warning-bg: var(--status-warning-bg);
  --color-status-danger: var(--status-danger); --color-status-danger-bg: var(--status-danger-bg);
  --color-status-info: var(--status-info); --color-status-info-bg: var(--status-info-bg);
  --color-art-coral: var(--art-coral); --color-art-coral-dark: var(--art-coral-dark);
  --color-art-cream: var(--art-cream); --color-art-green: var(--art-green);
  --color-art-green-dark: var(--art-green-dark); --color-art-green-light: var(--art-green-light);
  --color-art-blue: var(--art-blue); --color-art-blue-dark: var(--art-blue-dark);
  --color-art-blue-medium: var(--art-blue-medium); --color-art-blue-light: var(--art-blue-light);
  --color-art-yellow: var(--art-yellow); --color-art-yellow-dark: var(--art-yellow-dark);
  --color-art-purple: var(--art-purple); --color-art-purple-light: var(--art-purple-light);
  --color-art-pink: var(--art-pink); --color-art-pink-dark: var(--art-pink-dark);
  --color-art-pink-light: var(--art-pink-light); --color-art-white: var(--art-white);
  --color-desk-wall: var(--desk-wall); --color-desk-light: var(--desk-light);
  --color-desk-wood: var(--desk-wood); --color-desk-edge: var(--desk-edge);
  --color-feature-calendar: var(--feature-calendar); --color-feature-tasks: var(--feature-tasks);
  --color-feature-journal: var(--feature-journal); --color-feature-focus: var(--feature-focus);
  --color-feature-notes: var(--feature-notes);
  --color-feature-foreground: var(--feature-foreground);
  --color-journal: var(--journal); --color-journal-edge: var(--journal-edge);
  --color-journal-soft: var(--journal-soft); --color-journal-line: var(--journal-line);
  --color-journal-cover: var(--journal-cover); --color-journal-fold: var(--journal-fold);
  --color-highlight: var(--highlight);
  --color-tag-ink-dark: var(--tag-ink-dark); --color-tag-ink-light: var(--tag-ink-light);
  --color-scene-sky-top: var(--scene-sky-top); --color-scene-sky-middle: var(--scene-sky-middle);
  --color-scene-sky-bottom: var(--scene-sky-bottom); --color-scene-light: var(--scene-light);
  --color-scene-hill-back: var(--scene-hill-back); --color-scene-hill-middle: var(--scene-hill-middle);
  --color-scene-hill-front: var(--scene-hill-front); --color-scene-tree: var(--scene-tree);
  --color-scene-trunk: var(--scene-trunk); --color-scene-roof: var(--scene-roof);
  --color-scene-wall: var(--scene-wall); --color-scene-window: var(--scene-window);
  --color-scene-door: var(--scene-door); --color-scene-foreground: var(--scene-foreground);
  --color-sidebar: var(--sidebar); --color-sidebar-foreground: var(--foreground);
  --color-sidebar-primary: var(--primary); --color-sidebar-primary-foreground: var(--primary-foreground);
  --color-sidebar-accent: var(--accent); --color-sidebar-accent-foreground: var(--accent-foreground);
  --color-sidebar-border: var(--border); --color-sidebar-ring: var(--ring);
  /* Mixed toward the text color, so contrast grows in both themes. Opacity would lower it. */
  --color-primary-hover: color-mix(in oklab, var(--primary) 90%, var(--foreground));
  --color-destructive-hover: color-mix(in oklab, var(--destructive) 90%, var(--foreground));
  --radius-sm: 0.25rem; --radius-md: var(--radius); --radius-lg: 1rem; --radius-xl: 1.25rem;
}
```

- **One pink:** `primary` marks the main action, links, today and the current choice. It never means an error. Errors and past due use the orange-red `status-danger`, always with an icon and text.

---

## 2. Typography, Spacing, Radius & Elevation
- **Fonts:** Load `Nunito` (`--font-sans`) via `next/font/google` in `app/layout.tsx`.
- **Floors:** Never `< 14px` for interactive labels/body text; never `< 12px` for metadata. Apply `tabular-nums` to all dynamic numbers (timer, checklist `2/5`, dates, `.ics` counts).

| Role | Tailwind Class | Usage |
| :--- | :--- | :--- |
| Timer Display | `text-7xl font-extrabold tabular-nums tracking-tight` (`text-4xl` below 1024px) | Active Focus countdown only |
| Page Title (`h1`) | `text-3xl font-extrabold tracking-tight` (`text-xl` in the top bar below 1024px, `text-2xl` on the login and sign-up cards on phones) | Exactly one `<h1>` per route |
| Greeting | `text-4xl font-extrabold tracking-tight` (`text-3xl` below 1024px) | Over the view on Home |
| Section Heading (`h2`) | `text-lg font-extrabold` | Column headers, dialog titles, month header |
| Card / Note Title (`h3`) | `text-base font-bold` | Task titles, note/journal list titles |
| UI Body | `text-sm` (`font-bold` on buttons) | Buttons, inputs, checklists, calendar rows |
| Editor Prose | `text-base leading-6` (`leading-7` on paper) | Notes/Journal body & Focus scratchpad. Headings in the text are `text-xl`, `text-lg` and `text-base`, all `font-extrabold` (`.rich-text` in `globals.css`) |
| Metadata / Badge | `text-xs font-medium` (`font-bold` in badges) | Tags, timestamps, autosave status, helpers |

- **Spacing (4px grid):** Only Tailwind steps `1, 1.5, 2, 3, 4, 5, 6, 8, 12` (no arbitrary `p-[13px]`). Rhythms: `gap-2` (inside buttons/badges), `gap-3` (stacked cards/fields), `p-4` (cards/panels), `p-4 md:p-6` (page containers), `gap-6` (top-level regions).
- **Radius:** `rounded-sm` (4px: checkboxes, focus rings on text links), `rounded-md` (12px: buttons, inputs, cards, rows, menu items, alerts), `rounded-lg` (16px: menus, Dialog, AlertDialog, auth card, panels, a row of buttons that holds `rounded-md` items), `rounded-xl` (20px: the view on Home), `rounded-full` (badges, tags, avatars, today in the month grid).
- **Panels:** A `Panel` (`components/ui/panel.tsx`) is a soft `bg-muted` surface with a heading and one or more `Card`s. Use it to group content instead of leaving text on the page background. Page titles may stand on their own.
- **Elevation:** Default containers use `shadow-none border border-border`. Popovers/menus use `shadow-sm border border-border dark:shadow-none dark:bg-popover`. Modals/Sheets use `shadow-md dark:shadow-none dark:bg-popover`.
- **The view:** One illustration of a house in the hills (`components/illustrations/study-view.tsx`), `aria-hidden` and drawn with the `--scene-*` tokens. It shows the morning, afternoon or evening of the profile's timezone, like the greeting. The dark theme always shows the evening, so nothing glares. It appears only on Home and above the running Focus timer, never moves and never shows progress. Text on it uses `text-scene-foreground` in the upper half, where contrast is at least 4.5:1. Everything else sits in a `Card`.
- **Motion:** Max `150ms` (`ease-out` enter, `ease-in` exit), always prefixed with `motion-safe:`.
- **Icons:** `lucide-react` (`14px` badges, `16px` buttons, `18px` Reminders, Settings, Theme and Sign out, `40px` empty states). The seven sections have one illustrated set, `components/illustrations/section-icons.tsx` (`26px` in the navigation and in rows, `20px` in Home's day columns), drawn with the `--art-*` tokens. They are `aria-hidden`, always sit next to a text label, and never stand for an action or a status.
- **App icon:** a house with an open book as its roof (source: `docs/assets/icon.svg`, with its own copies of `primary`, `--art-yellow`, white and a light pink). `app/icon.png` (192px), `app/favicon.ico` (16, 32 and 48px) and `app/apple-icon.png` (180px, square, because phones round the corners) are drawn from it. Replace all three together.

---

## 3. `shadcn/ui` Component Contract
Compose exclusively from these `shadcn/ui` primitives (no custom modals, menus, toasts, or `window.confirm()`):
- **Touch sizes:** The `touch:` variant in `app/globals.css` covers every screen under 768px and any larger one whose main pointer is a finger, such as a tablet or a phone on its side. Use it for the size of targets and field text, and width breakpoints for the layout.
- **Low windows:** `low:` (up to 540px high) is for a phone on its side. A month gets lower days there, down to 24px, and a menu opens beside its button. `very-low:` (up to 400px, also a page at 400% zoom) lets the top and the bottom bar scroll away. The bar of an open note or entry stays, because it says whether the text is saved.
- **`Button`:** `h-9` with a mouse, `touch:min-h-11 touch:min-w-11`; in the 48px top bar it looks `h-9` and an invisible edge keeps the 44px (`barButtons`); outline uses `border-input`; icon-only requires `aria-label`.
- **`Card`:** Flat `shadow-none border border-border`; never nest `Card` inside `Card`. A `Panel` is not a `Card`, so it can hold them.
- **`Badge`:** `rounded-full`; overdue/status pills must pair color + icon + text.
- **Tags:** Always `components/tag-badge.tsx`. A named color is a normal `Badge`. A color of its own fills the badge exactly as chosen, in both themes, with `tag-ink-dark` or `tag-ink-light` text, whichever has more contrast (at least 4.58:1). This is the only place where a color comes from the student and not from a token.
- **Color picker** (`components/tag-color-field.tsx`)**:** A button that opens the picker below itself, not in a popover, because it always fits there: the five named colors as radio buttons, a square (saturation across, brightness up), a hue slider and a hex field, with the tag as an example. The square is two sliders for screen readers, and the arrow keys move in both directions.
- **`Checkbox`:** A dash, not a tick, when only some of its items are chosen. Paired with `<Label htmlFor>`; hit target ≥ 24×24px with a mouse / ≥ 44×44px on touch.
- **Password fields:** Always `components/auth/password-field.tsx`. A ghost icon button inside the field, named `Show password` or `Hide password`, shows the text. It starts hidden, and hides again when the form is sent or the page is left.
- **`Dialog`:** centered with margins, never with `translate` (selecting text in a field breaks), `max-w-lg`, or as wide as the month in it (`monthDialog`), and at least 8px from the edge of the window; must include `DialogTitle` and `DialogDescription` (Task create/edit, `.ics` preview checklist, Ready-to-Resume exit prompt). One with a field is always a `FormDialog` (`components/form-dialog.tsx`): Back and Escape close it, and ask `Discard your changes?` first if something was typed. One may open over another, such as the link dialog over the task form, and Back closes the upper one first. The view of a task (`app/(app)/tasks/task-view.tsx`) fills the screen below 768px. Its row of buttons (`Edit`, `Delete`, `…`) stays in view at the bottom.
- **`AlertDialog`:** Mandatory for all destructive actions (delete task/note/journal entry, discard `.ics` preview).
- **`Sheet`:** Tablet/mobile nav drawer (`side="left"`).
- **`Popover` + `Calendar`:** Deadline picker; use the timezone saved in the profile, never the browser's, so the Taskboard and the Calendar agree. In a window under 660px high the month opens in a `Dialog`, because it fits neither above nor below its button.
- **Time of a deadline** (`app/(app)/tasks/due-field.tsx`)**:** A text field, never `<input type="time">`, because each phone shows its own picker for that. A clock button opens `ScrollColumn`s (`components/ui/scroll-column.tsx`) for hour, minute, and AM or PM below it. Each column is a `listbox` with one tab stop: scroll, tap, or use the arrow, Home, End and PageUp/PageDown keys. The chosen row is in the middle on `bg-primary`.
- **`Input` / `Textarea` / `Label`:** Visible `<Label htmlFor>` required (never placeholder-only; on a page of paper in Notes and Journal the title and text have a hidden label, because the page itself says what they are); use `border-input`. Text is `text-sm`, and `touch:text-base` because iOS zooms the page for smaller fields.
- **`SearchSelect`** (`components/ui/search-select.tsx`)**:** A `Popover` with a search field over a grouped list, for lists too long to scroll, such as the timezones. The keyboard focus stays in the search field. The list is as wide as its button, but at least `18rem`, and opens at the chosen option.
- **`Select` & `DropdownMenu`:** Required non-drag, keyboard-accessible status transitions on every Taskboard card (WCAG 2.5.7).
- **`Tabs`:** Mobile Taskboard column switcher (`To-Do`, `In-Progress`, `Complete`). Settings tabs look the same but are links in a `<nav>` with `aria-current="page"`, because each one opens its own address.
- **`Skeleton`:** Co-located `loading.tsx` matching exact final geometry.
- **`Alert`:** Inline persistent errors (`variant="destructive"`, `role="alert"`) and offline backup notices (`role="status"`).
- **`Sonner`:** Single `<Toaster position="bottom-right" />` in `app/layout.tsx` for transient confirmations only (never blocking errors). It stays above the bottom nav below 768px (`--toast-bottom`), its button looks like an outline `Button`, with the normal focus ring, and a message with `Undo` stays 10 seconds, one about a reminder a minute. The time stops under the mouse and while the keyboard focus is in the message. Its text is `text-sm` and grows with the browser's text. While a message is open, whatever gets the keyboard focus stays above it, and below 1280px a dialog and the menu have `15rem` of room at their end, so that no button is under it.
- **`Separator` / `Tooltip`:** Essential labels must never live solely inside a `Tooltip`.

---

## 4. Responsive Shell & Screens
- **Global Shell:** Top chrome strictly capped at `h-12` (48px). Zero horizontal scroll at `320px` width.
  - **Desktop (≥ 1024px):** Fixed left sidebar (`w-60 bg-sidebar`, no border) with flat links (`Home`, `Tasks`, `Calendar`, `Notes`, `Journal`, `Flashcards`, `Focus`), and at the bottom `Reminders`, `Settings`, `Theme` (a menu) and `Sign out`. Every row is `min-h-11`, and the current link has `bg-sidebar-accent`, bold text and a `4px` bar in `primary` at its left edge (at the top edge in the bottom bar on phones); `<main>` is `flex-1 max-w-6xl mx-auto p-6`.
  - **Tablet (768–1023px):** Collapse sidebar into `48px` top bar with `Sheet` drawer button.
  - **Mobile (320–767px):** `48px` top bar (`<h1>` + primary action) + fixed `h-14` bottom nav (`pb-[env(safe-area-inset-bottom)]`, `min-h-11` targets). The bar holds five links: `Home`, `Tasks`, `Calendar`, `Notes`, `Focus`. `Journal` is in the drawer and on Home, `Flashcards` is in the drawer, and later sections go there too.
  - **Focus mode (all sizes):** While a session is open on `/focus`, the sidebar, top bar and bottom nav are hidden (`focus-mode:` variant in `app/globals.css`). A `48px` bar holds `Leave focus` and `This week`. While the timer is scrolled out of view, the bar also shows the time and `Pause`, and below 640px its other two buttons are icons then. A problem, such as a `Pause` that didn't reach the server, shows under the bar then, and the status row of the note moves down for it. Leaving goes to Home and the timer keeps running.

| Screen & Route | Desktop (≥ 1024px) | Mobile (320–767px) | Key Rules |
| :--- | :--- | :--- | :--- |
| **Landing** (`/`, signed out) | `48px` bar (icon, name, links to the sections from 1024px, `Sign in`, `Create an account`), no shell. Centered headline over the desk on `bg-desk-wall`, then one color block per tool in `grid-cols-2 gap-5` (Focus takes the full row), then a closing band and a footer | Left-aligned headline, its own desk drawing without the lamp, blocks stacked, bar without the button | `proxy.ts` shows it when there is no session cookie. It is built ahead of time and never queries the database, and its links have `prefetch={false}`. The desk and the examples in the blocks are pictures (`aria-hidden`), so the text beside them must say the same. The examples use the real `Card`, `Panel` and `Badge` with made-up content and hold no controls. |
| **Login** (`/login`) | Centered `Card` (`max-w-[400px] p-6`), no shell | Full-width `px-4` centered card, `min-h-dvh` | Username or email, password, `Remember me` (ticked, with a one-line hint), `Sign in`, links to sign-up and forgotten password, then two full-width `h-11` OAuth buttons (Google, GitHub). Errors show in an inline `Alert` (`variant="destructive"`) and never say whether the account exists. |
| **Sign-up, passwords, welcome** (`/sign-up`, `/forgot-password`, `/reset-password`, `/welcome`) | Same card as Login (`components/auth/auth-card.tsx`) | Same as Login, name fields stacked | Errors sit under their field and focus moves to the first one. Submit buttons stay enabled with `aria-busy`, so focus is not lost. |
| **Home** (`/`) | The view with the greeting, the date and the Focus `Card`. Then Reminders, and the calendar's `Upcoming`, 7 days ahead. Then `grid-cols-2 gap-6`: Recent notes, and Past due over Journal | The view from edge to edge with the Focus `Card` over its lower end, then Reminders, Past due, `Upcoming`, Recent notes, Journal | Signing in leads here. Each part has its own `Suspense` and error boundary instead of `loading.tsx`, so one slow or failed query never blocks the rest. `Upcoming` is the same component as in the calendar (`components/calendar/upcoming-list.tsx`), so an empty Today is left out here too. Its days are links that open the day in the calendar. The Past due panel uses the badge in section 5 under the title, with the outline buttons `Done` and `New date` beside it, or below it where the row is too narrow. It is left out when nothing is past due. The Reminders panel lists what is due, with a `Done` button, and what comes later today, 5 at most. It is left out when there is nothing. The `<h1>` is `Home`, which only screen readers get from 1024px, because the greeting stands there. |
| **Taskboard** (`/tasks`) | `48px` toolbar + `grid-cols-3 gap-4` of `Panel`s (`To-Do`, `In-Progress`, `Complete`) with `gap-2` between cards | `Tabs` switcher above single-column list (`gap-3`) | Max 6 elements per card: title, ≤ 3 tag badges (`+N`), checklist count (`2/5`), next planned time (hourglass and `Planned`), deadline (`Due`), priority (flag icon and word, nothing for `none`). A card shows only what the task has. Below 768px a move by the menu keeps the page in place and shows a message with `Undo`. Above the board, `Filter` opens a `Popover` (due date, priority, tags). While it is on, `Showing 4 of 23` and `Clear filter` stand beside it, and an empty column says `Nothing matches the filter`. A click on a card opens the view of the task (title, deadline, status, priority, tags, description, planned times, study time once it has some, checklist to tick), and its title is the link for the keyboard. Card `DropdownMenu` has explicit `Move to…` actions, and `Due today`, `Due tomorrow` and `Due next week` while the task is past due. |
| **Calendar** (`/calendar`) | `grid-cols-[1fr_320px] gap-6` from 1440px, stacked below that because a day of the month would be under 115px wide: month grid (`min-h-[540px]`) over `Upcoming` and the imported calendars, beside the day agenda, each in a `Panel` | Stacked: month grid, day agenda, `Upcoming`, imported calendars | Max 2 truncated pills + `+N more` per cell. The first open task is always one of them, a late one before others. Then comes what is still ahead, then what is over or done, then reminders. On phones a pill is a bar, and a dot for a reminder. `Month`, `Week` and `Day` are toggle buttons (`aria-pressed`) in a `bg-muted` row. Week and day show hours from top to bottom (`3rem` each, `3.5rem` for a finger), whole-day items above them, and overlapping items side by side. From 768px the names of the days stick to the top while the hours scroll. Below 768px the week shows one day under a strip of seven. Each day is a section with lists in order of time, not a grid role, and every item is a button that moves the focus to it in the day agenda. `Upcoming` has one card per day that has something on it, from today to 30 days ahead: 5 days and then a button for the rest, at most 4 items per day, in as many columns as fit (at least `13rem` each). One line above the days counts the tasks that are past due, and is left out when there are none. The whole card is one button that opens the day in the grid. The top bar has `New` (a menu with `Event`, `Task` and `Reminder`) as its main button and an outline `Import`, which is only an icon on phones. The event form is a `Dialog` like the task form, and only own events have an edit button in the day agenda. An event that repeats first asks for `Only <date>` or `All dates`, in the same `Dialog`, and its delete question has both as buttons. Weekdays in the form are seven toggle buttons in one row. `.ics` upload opens `Dialog` with Select All, scrollable checklist (`max-h-[50vh]`), and re-upload prompt ("Update existing" vs. "Import as new"). |
| **Notes** (`/notes`) | **List:** `grid-cols-3 gap-4` of cards on `bg-muted` (`document-card.tsx`), each a small sheet with the start of the text over the title and date. **Open:** a `48px` bar (`← Notes`, title, status, delete) over a page of paper (`max-w-[52rem] p-16`, `border-input rounded-sm shadow-sm`) on a `bg-muted` desk (`document-page.tsx`) | **List:** one column of cards with title, two lines of text and date. **Open:** the same bar takes the place of the top bar, and the paper runs down to the bottom bar | Above the cards is the field `Search all notes` (`md:max-w-sm`, a magnifying glass on the left that turns into a spinner, `Clear the search` on the right), and below it a row of links: `All notes`, each folder, `Archived`, and `New folder`. It scrolls sideways on one line below 768px and wraps above. An open folder has its name as a heading, with rename and delete. Folders are flat. Each card has a `…` menu in its corner, beside the link and not in it, and the open note has the same menu in its bar. Below 640px `Delete` is in that menu, because the bar has no room for both buttons beside `Saved locally — retrying`. Pinned cards come first and say `Pinned`. With something in the field, one column of results takes the place of the folders and cards: title, up to three lines around the first match, date, folder and `Archived`, with the words in `<mark>` (`bg-highlight`, bold). The number found is a `role="status"`, and the last results stay until the next ones are there. The list and an open item are separate pages. The bar stays in view and shows live `role="status"` (`Saved`, `Saving…`, `Saved locally — retrying`, `Not saved`), with a `Details` button that leads to the explanation when something isn't saved. The title wraps, and Enter leads from it to the text. Per-keystroke `localStorage` backup + `800ms` debounced DB save. `New note` only opens an empty page, and the first save creates the note. Text that is only in this browser gets an `Alert` over the list with `Open and save it`. `← Notes` returns to the same place in the list. |
| **Journal** (`/journal`) | An open book (`components/journal/book.tsx`): a `bg-journal-cover` edge around two pages (`grid-cols-[5fr_8fr]` from 768px; the list has equal pages up to 1280px, so that a finger can hit the days of its month) with a shaded fold. **List:** a month with a mood face on each day that has an entry, beside every entry by month. **Open:** the bar and buttons of an open note, then date, mood, type, task, the focus session if there is one, and the entries before and after on the left, and the text on lined paper (`.ruled`) on the right | One page with the fold on its left and the cover behind it: the month over the entries, or date, mood, and type over task, each beside its label, over the text | Looks different from Notes on purpose: notes are documents, a journal is days. Purple (`journal` tokens) belongs to the Journal, and pink stays for main buttons and focus. A face always has its mood in words next to it or in its name. The mood is five radio buttons with `Clear`. The arrows and the list of months skip months without entries. `Find a date` under the month lists the entries of that day, or the nearest ones, as the same lines as in the list. A day with several entries fills it in. Saving works as in Notes, and a new entry is called `New entry` until its first save gives it a number. Every line of text is `1.75rem` high, or it leaves the lines. |
| **Flashcards** (`/flashcards`) | **List:** `grid-cols-3 gap-4` of cards on `bg-muted` (`card-grid.tsx`), each with the name of the deck and its number of cards. **Open:** `max-w-3xl`, with `← All decks`, the name with rename and delete, and a `Panel` of cards, front (bold) and back side by side | **List:** one column. **Open:** the back stands below the front | `New deck` and `New card` are the main button of their page. Sides are shown with their formatting (`card-text.tsx`). The form for a card has two fields with the formatting buttons of task descriptions, and `Add and write another` beside `Add card`. The newest 50 cards are shown, then `Show all`. **Study** (`/flashcards/[deckId]/study`): `max-w-2xl`, one card at least `18rem` high with its text in the middle, and below it one row with previous, `Show the back` (the main button) and next. The side is an `aria-live="polite"` region, so a screen reader hears it without leaving the button. **Quizzes** (`/flashcards/quizzes`): a second list beside the decks, with `LinkTabs` above both. An open quiz looks like an open deck. Its answers are hidden until `Show answers`, and then a check mark in `text-status-success` (and `(correct)` for a screen reader) stands at the right ones. In the form of a question every option has a checkbox on its left, and its field has no formatting buttons, because six rows of them would hide the text. **Taking a quiz** (`/flashcards/quizzes/[quizId]/attempts/[attemptId]`): `max-w-2xl`, one question in a card. Every option is a whole row to click, at least `min-h-11`, with a radio button or a checkbox. After the answer the same rows say `Right answer` and `Your choice` in words and with an icon, never by color alone (`graded-answer.tsx`), and the result shows all questions that way. **Past results** are a `Panel` above the questions of a quiz, with the newest five and `Show all`. The focus goes to the button of the next step, whose group is named by the verdict, and the page scrolls to the verdict if a long question has pushed it out of view. An error of a button shows at the card or under the name of the deck. |
| **Focus** (`/focus`) | **Before:** `max-w-5xl grid-cols-2 gap-6`: start form + this week's tasks, with the app's navigation, and above them the last Ready-to-Resume note. **During:** `bg-muted` page with one `Card` per panel: the view (if the window is tall enough), timer and task over the scratchpad (`20rem`), the note (`max 48rem`), and on breaks this week's tasks (`15rem`). Without a note, one `40rem` column, and in a low window the page scrolls. | Timer `Card` with text controls (`Pause`, `Finish early`, `End session`) in a row below 640px, that scrolls with the page, a row of buttons (`aria-pressed`) that picks Note, Scratchpad or This week, and that one panel | Task and note are both optional. The week's tasks are hidden during work unless opened with the button, and shown on breaks. On a phone the break only adds the button and never switches panels. No text sits outside a panel, and the note's fields have borders here. Modifiable intervals (the student's own from Preferences, 25/5/15 at first; 5–90m work / 1–30m break / 5–60m long break after every 4th work phase, with four dots and `Phase 3 of 4` on the timer), wall-clock `Date.now()` math. `Countdown` and `Flowtime` are two buttons (`components/ui/segmented.tsx`, `aria-pressed`) at the top of the start form. Flowtime counts up (`1:02:10` from an hour on), has `Take a break` instead of `Finish early`, and a hint for the length of the break. After more than 15 minutes without activity, the End dialog asks `How long did you work?` with two radio buttons. Returning to active session prompts **"Resume or end?"**. `Finish early` is `Back to work` on a break, and is left out until "Resume or end?" is answered. Ending triggers Ready-to-Resume `Dialog` (how much work is saved, and 2 optional fields: *Where I stopped* + *First step next time*). |
| **Focus history** (`/focus/history`) | Two links above both pages, `Timer` and `History` (`components/link-tabs.tsx`, as in Settings), hidden during a session. `max-w-5xl grid-cols-[2fr_3fr] gap-6`: a `Card` with the week, its arrows, the total (`text-3xl font-extrabold`), a bar for each day in `bg-art-blue` and the time of each task, beside a `Card` with the sessions by day, the newest first | The same cards, one below the other | Each bar has its time above it (`1:35`), so the chart needs no axis, and a screen reader hears `Monday, January 11: 50 min`. An arrow that leads nowhere is `aria-disabled` and keeps the focus. A week without sessions says so. Each session has two icon buttons: one writes its journal entry or opens it, the other deletes it and asks first. |
| **Reminders** (`/reminders`) | Link above Settings in the sidebar, with a bell and a `Badge` such as `2 due`. `max-w-3xl` column with up to three `Panel`s: `Due now`, `Coming up`, `Finished` | Link in the menu, not in the bottom nav. The buttons of a row go below its text where it is too narrow | Each row has `Edit` and `Delete`, and `Done` while it is due. The form is a `Dialog`: title, day, optional time, repeating, email. When a reminder's time comes, a message with `Close` and `Done` shows for a minute, also in Focus, but not while a dialog or menu is open. More than three at once are one message with `Show`. |
| **Settings** (`/settings/profile`, `/preferences`, `/tags`, `/account`) | Link between Reminders and Theme in the sidebar. Centered `max-w-3xl`: tab row + one `Card` | Link in the menu, not in the bottom nav. Four tabs in one row, `min-h-11`, no sideways scroll at `320px` | Tag rows: badge, task count, icon buttons with an `aria-label` that names the tag. Deleting a tag opens an `AlertDialog` that says how many tasks use it. Preferences has the same card for the end of a focus phase as the start form, and the lengths that a session starts with (`components/focus-length-fields.tsx`, also in the start form). |

### Emails
- **One source:** `lib/email/render.ts` builds the HTML and the plain text from one `Message`, so both say the same. It escapes every value.
- **Layout:** the house on top at a different time of day per email, then the icon and name, heading, text, buttons, and a small ending under a line. One column, at most `560px`, light theme only.
- **Mail apps are not browsers:** tables and inline styles, with the light tokens copied as hex. Pictures are PNGs in `public/email` (drawn from `docs/assets/email`), because many mail apps don't show SVG. Emails that were already sent keep loading them, so never rename or delete one.
- **Pictures can be blocked:** nothing important may be only in a picture.

### Text in other languages
- **Direction:** the page stays left to right. Everything that a student typed gets `dir="auto"`, on the element that cuts it off, so that Arabic and Hebrew start on the right.
- **Enter in a text field:** check `lib/is-composing.ts` first, because Enter can also accept a Japanese or Chinese word.
- **Translation by the browser:** `lib/translated-page.ts` keeps pages working. Only the app's name has `translate="no"`, and the editor sets it on its own text.

---

## 5. Empty, Loading, Error & Overdue States
Every authenticated route needs a `loading.tsx` and a `'use client' error.tsx`. The `error.tsx` may sit in a parent folder. Home and the lists of Notes and Journal use their own `Suspense` and error boundaries instead, so that the page around them shows at once.
- **Empty:** Centered `max-w-sm py-12 text-center` with a `40px` icon (the section's drawing, or a muted line icon), 1-line heading, 1-sentence guidance, 1 primary `Button`. Empty Taskboard columns use `border-dashed border-border`.
- **Loading:** `Skeleton` matching exact column/row geometry. Submitting buttons stay enabled and set `aria-busy="true"` + 16px spinner (section 6). No blocking modals during Note/Journal autosave.
- **Error:** `error.tsx` renders `Alert` (`variant="destructive"`) + `Try again` (`retry()`, which this version of Next.js passes instead of `reset()`). Form errors use `aria-describedby` + `text-status-danger`. Notes/Journal offline state keeps `localStorage` draft and shows persistent recovery `Alert` + `Retry sync` (never silently overwrite newer local drafts).
- **Overdue (`To-Do` / `In-Progress` only):** Non-interactive `Badge` (`bg-status-danger-bg text-status-danger border border-status-danger/30`) + 14px clock icon + `"Past due · [Date]"`. **Zero** full-card red fills, streak counters, or scolding copy. Completed tasks never show overdue badges. In the calendar's month the pill only swaps its circle for the clock in `text-status-danger`, and the cell tells screen readers how many are past due.
- **Over (events):** `text-muted-foreground` and `"· Over"` after the time. Never orange-red, because an event that ended is not a problem.

---

## 6. Keyboard, Focus & WAI-ARIA
- **Focus Ring:** `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`. `scroll-margin` on focused elements keeps them clear of whatever stays in view (WCAG 2.4.11): `--sticky-top` (64px, more while a problem shows under the bar in Focus), `--sticky-row` for an editor's status row, and at the bottom 72px, or `15rem` while a message is open.
- **Formatting buttons (`components/rich-text/text-toolbar.tsx`):** One `toolbar` with one Tab stop and arrow keys. Every button has a name, and `aria-pressed` with `bg-accent text-primary` when the text at the cursor has that format. From 768px it is a second row that wraps where it doesn't fit, and stays under the `48px` bar. Below 768px it shows only while someone writes, over the bottom bar and above the on-screen keyboard, with the seven buttons that fit 320px. The rest can be typed there: `## `, `1. `. Pressing a button never takes the focus from the text, or a phone would close its keyboard. There, Shift+Tab from the text leads to the buttons. **In a form** (`isInForm`, the description of a task) the same row stands above the text at every width, with the seven buttons on phones, and Tab never indents, because Escape closes the form.
- **Tab in the text:** in a list it indents, but only after another key, a click or a change, so that passing through never edits anything. After Escape, Tab leaves the text.
- **Writing on paper:** The title and text of an open note or entry have no ring. The text cursor shows the place and the edge of the paper turns `border-ring`.
- **After a link:** `components/shell/page-focus.tsx` moves the focus to the new `<main>` when the link that was followed is gone, so Tab continues in the new page.
- **Skip Link & Titles:** First tab stop in `app/layout.tsx` is a `Skip to main content` link targeting `<main id="main-content" tabIndex={-1}>`. Every route exports a unique `metadata.title`; a note's or entry's page uses its own name. A layout must not set a plain `title`, because that removes `| Simply Study` from the pages below it. `PageAnnouncer` reads the title to screen readers after a navigation.
- **Buttons that wait:** Never disable the button that was pressed, because the browser then drops the keyboard focus. Use `aria-busy` and ignore a second press.
- **High contrast mode:** The browser removes backgrounds and shows transparent borders there. A state that is only a background, or a hidden border, needs a `forced-colors:` rule.
- **Calendar Grid:** Roving `tabIndex` (`0` on selected day, `-1` on others), `role="grid"`, arrow/Home/End/PageUp/PageDown navigation, `aria-live="polite"` on month/year heading.
- **Focus Timer:** Countdown inside `role="timer" aria-live="off"`. Separate `sr-only aria-live="polite" aria-atomic="true"` region announces only start, 5 min left, 1 min left, phase switch, and pause/resume.
- **Focus in the tab and at the end of a phase:** Once a session runs here, the tab's title shows the time in minutes (`24 min left · Work`, `Break time · 5 min`, `Paused · Work`, and in Flowtime `42 min · Work`). Under the start form, a `Card` (`components/focus-alert-fields.tsx`) has a checkbox for the chime and one for notifications.

---

## 7. PR Rejection Checklist ("Never Do This")
- ❌ Raw color literals or default Tailwind palette utilities in `app/` or `components/`.
- ❌ Pure `#000000` dark backgrounds, pure `#FFFFFF` dark body text, or drop shadows for dark-mode elevation.
- ❌ Interactive borders using `--border` instead of `border-input`.
- ❌ Color-only status/error indicators (must pair with text or 14px icon).
- ❌ Drag-only Kanban transitions or keyboard-inaccessible cards.
- ❌ `aria-live="polite"` or `"assertive"` on per-second Focus timer ticks.
- ❌ `outline-none` without a compliant `focus-visible:` ring.
- ❌ Fixed container heights (`h-[180px] overflow-hidden`) that clip text at 200% zoom (use `min-h-*`).
- ❌ Top header > `48px` (`h-12`; the formatting row of an open document is the exception), nested `Card` inside `Card`, or folders inside folders in Notes.
- ❌ Popups/banners interrupting an active Focus Session. There are two exceptions. A reminder that the student made: its message shows there too, for a minute. And the end of a phase: a soft chime, which can be turned off, and a notification from the browser if the student asked for it. Neither covers anything on the page or needs a click.
- ❌ `window.alert()`, `window.confirm()`, or unstyled `<input type="file">`.