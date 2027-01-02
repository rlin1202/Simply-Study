# Missing features and nice-to-haves

What the app can't do yet, as of the release of 2027-01-01, and ideas for later. `scope_release_plan.md` says what goes into each version. Of the rest:

- **Later, if it comes up:** extra dates, "this and all later" changes, custom time zones and week-number rules in .ics files, zipped exports, merging note versions, paging, wrong device clocks, changing the account's email, a password form in Settings (Better Auth's `/change-password` is switched off until then, and must send the "Your password was changed" email), the theme in Settings, refusing leaked passwords, and a bot check on sign-up (sooner if spam accounts appear).
- **Not planned:** inviting people, "blocked by" links between tasks, checking off steps on the card (the view of a task does it), events without a UID, events that repeat more than once a day, days past 31 of one long repeating event, the end of a series longer than ten years, and changing focus lengths during a session.

## Missing today

- **Gmail is a stopgap for sending:** about 500 emails a day, and Google may block sign-ins from a server. Move to Resend with a domain before real users depend on it.
- **Task descriptions: indenting a list.** Tab leads to the next field there. Typed Markdown with an indent from before stays.
- **.ics: the room of a class (`LOCATION`):** left out of the import without a word, and an own event has no field for a place.
- **.ics: extra dates (`RDATE`):** the event is imported without them and the gap is reported.
- **.ics: "this and all later occurrences" changes:** skipped and reported.
- **.ics: custom time zones:** zones that only the file defines are skipped and reported. IANA and common Windows names work.
- **.ics: events without a UID:** skipped, because a re-upload couldn't match them.
- **.ics: events that repeat more than once a day:** refused on purpose, because expanding them could take too long.
- **Notes, Journal and task descriptions: tables, images, quotes and code** have no button. Typed or pasted Markdown for them stays as plain text.
- **Focus: the scratchpad in two tabs:** the last save wins, without a warning, and the browser keeps only the newest unsaved text. Notes and Journal do warn.
- **Focus: larger text on a phone.** With the browser's text at 200%, the three buttons of the timer overlap.
- **Focus: the four dots in high contrast** are hard to see. The text beside them says which work phase it is.
- **Notes: moving or archiving several at once.** Each one has its own menu.
- **Notes: folders in another order.** They are sorted by name.
- **Notes: two folders whose names begin the same** can look the same in the row above the cards. The heading and the list to move to show the whole name.
- **Formatting buttons at 320 pixels** are 39 pixels wide instead of 44, so that all of them fit. On a phone on its side, the last one is on a second line.
- **Journal: the view of a task doesn't list the entries about it,** and the session of an entry can't be changed or taken off.
- **Flashcards: Undo after deleting a card or a deck.** It asks first, and then they are gone.
- **Flashcards: pictures on cards.** The app has nowhere to store files.
- **Flashcards aren't on the landing page,** which still shows the tools of version 2.
- **Notes and Journal: unsaved text** stays unencrypted in the browser until it is saved, also after signing out.
- **Calendar: tasks for all dates of a repeating event at once.** Each date has its own "Add to tasks".
- **Calendar: the focus after "Add to tasks" on an imported event** goes to the heading of the day, which can be out of view on a long day. The page doesn't move, but the next Tab scrolls up.
- **Calendar: long repeating events:** one that lasts over 31 days shows only its first 31 days.
- **Calendar: very long series:** a series with a set number of repeats that runs over ten years is shown as endless.
- **Calendar: week-number rules** that name no weekday are reported as unsupported.
- **Calendar: full descriptions:** the agenda shows the first 1,000 characters. The form for an own event has all of it, but an imported event can't be opened.
- **Calendar: a screen reader may say "Calendar" over the new date** when another month opens. Seen in the page's code, not yet heard with a real screen reader.
- **Translation by the browser:** pages keep working, but some text stays in English, and so does what is written in a note.
- **Saving on a bad connection (found by a tester):** if the answer gets lost after the server has saved, trying again adds a new event or planned time twice. An imported calendar no longer has this problem, because the browser picks its id. The same would work here, without another column. "Discard" while something is being saved closes the form, but doesn't take the save back.
- **Selecting in the search for a timezone:** in Chrome, a drag to the left out of its list selects the wrong half of what was typed. The keyboard and a double click work.

## Nice to have

- **Account controls:** downloading your data and deleting your own account.
- **Bot check on sign-up,** such as Cloudflare Turnstile. The limits slow bots down, but one with many networks could still use up the free emails of a day (500 with Gmail, 100 with Resend).
- **Refuse leaked passwords** by checking them against Have I Been Pwned.
- **Focus: alert while another page or no page of the app is open.** Only an open Focus page tells when a phase ends.
- **.ics: calendars that update themselves** from a pasted link, instead of uploading a new file. Planned for v4, with the trade-offs in `scope_release_plan.md`.
- **.ics: test with real exports** from Ryan's Canvas, Google and Outlook calendars. The tests use files written to match those formats.
- **.ics: HTML descriptions** as plain text or Markdown.
- **.ics: zipped exports,** which is how Google Calendar provides them.
- **Focus: a scratchpad whose session ended meanwhile.** Text typed without a connection is only brought back while its session is open. After that it stays hidden in the browser for a day and is then deleted.
- **Focus: remember the last work and break lengths.** The form starts with the lengths from Preferences.
- **Focus: change the lengths during a session.**
- **Focus: the scratchpad of a past session.** It stays saved, but the history shows only the two notes from the end.
- **Focus: correct the display when the device's clock is wrong.** Saved times of a countdown are right either way. With a clock that is more than 15 minutes slow, a flowtime session that is never ended can lose its last stretch, and "How long did you work?" can come too early or be refused once.
- **Flashcards: many cards at once,** pasted from a list or a file, and exporting them.
- **Flashcards: study with the back first,** for words of a language.
- **Quizzes: questions in another order,** or more questions from the deck for a quiz that is there already.
- **Flashcards: a due reminder covers the buttons** below a card on a phone, for a minute or until it is closed. The card itself can still be tapped.
- **A click on another page waits** while something is being saved or deleted, in the older parts of the app. React holds it back until the answer is there. Deleting a folder, a deck or a card and starting a quiz no longer do that (`use-background-action.ts`).
- **Quizzes: take only the questions that were wrong,** planned for version 4, and a clock for practice under time pressure.
- **Flashcards: move a card to another deck,** and search in a deck.
- **Search** by words in the journal. Notes have it since 3.1.
- **Notes: search without accents,** so that "cafe" finds "café".
- **The app in other languages.** A large change: the text is in about 140 files, and dates are always in US English.
- **Reminders: notifications on the device,** also when the app is closed.
- **Reminders: a button to be reminded again in ten minutes.**
- **Recently deleted:** a place to find notes and entries after the 10 seconds of Undo. Their rows stay for a day, but nothing shows them.
- **Merge two versions** of a note after a conflict, instead of choosing one.
- **Paging** for very long lists of notes or entries.
- **Calendar: jump to the first imported event** after an import.
- **Storage limits by size.** Each user has a limit on how many tasks, notes, entries, tags and calendars they have, but not on their total size. Many very long notes, or many different files uploaded into one calendar, still take a lot of space.
- **Notes and Journal: unsaved text of something deleted elsewhere.** It can be copied until the page is reloaded. After that the copy in the browser can't be opened.
- **Calendar: faster checklist for huge files.** With 5,000 events in the preview, ticking one takes almost a second.
- **Calendar: an exam behind homework.** A day in the month shows the most important things first, but two pieces of homework that are due all day can still hide an exam later that day.
- **Tasks: Undo out of Complete** gives the task today as its finish date, not the day it had.
- **Forms: Back after a reload.** If a form was open during the reload, the first press of Back does nothing.
- **Notes and Journal: small ones around leaving.** "Isn't saved yet" can show for a moment during a slow save, and a double click on "Back to Notes" can go back two pages.
- **Notes on a phone: a message over the last line.** While it shows, it can cover the place where the student types.
- **Times: "14 h 30" with spaces** isn't understood as a time.
