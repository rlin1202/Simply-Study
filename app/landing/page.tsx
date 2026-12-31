import type { Metadata } from "next";
import Link from "next/link";

import { TextLink } from "@/components/auth/text-link";
import { AppIcon } from "@/components/illustrations/app-icon";
import { Desk } from "@/components/illustrations/desk";
import {
  CalendarArt,
  FocusArt,
  JournalArt,
  NotesArt,
  TasksArt,
} from "@/components/illustrations/section-icons";
import {
  BoardExample,
  FocusExample,
  ImportExample,
  JournalExample,
  NoteExample,
} from "@/components/landing/examples";
import { Feature } from "@/components/landing/feature";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: { absolute: "Simply Study: everything you study with, on one desk" },
  description: "A calendar, a task board, a focus timer, notes and a journal that work together.",
  // The page also opens at /landing, so this tells search engines which address counts.
  alternates: { canonical: "/" },
};

const SECTIONS = [
  ["Calendar", "#calendar"],
  ["Tasks", "#tasks"],
  ["Focus", "#focus"],
  ["Notes", "#notes"],
  ["Journal", "#journal"],
];

/**
 * What signed-out visitors see at "/" (proxy.ts sends them here). It is the same for everyone, so
 * it is built once and needs no database. Its links are not prefetched for the same reason: the
 * login page looks up the session.
 */
export default function LandingPage() {
  return (
    <>
      <div className="bg-desk-wall">
        <header className="mx-auto flex h-12 w-full max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
          <p className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <AppIcon />
            <span translate="no">Simply Study</span>
          </p>
          <div className="flex items-center gap-6">
            <nav aria-label="Features" className="hidden items-center gap-6 lg:flex">
              {SECTIONS.map(([name, href]) => (
                <a
                  key={href}
                  href={href}
                  className="inline-flex items-center rounded-sm py-1 text-sm font-bold touch:min-h-11 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {name}
                </a>
              ))}
            </nav>
            <TextLink href="/login" prefetch={false} className="font-bold">
              Sign in
            </TextLink>
            <Button asChild className="max-md:hidden">
              <Link href="/sign-up" prefetch={false}>
                Create an account
              </Link>
            </Button>
          </div>
        </header>
      </div>
      <main id="main-content" tabIndex={-1} className="flex-1">
        <div className="bg-desk-wall">
          <div className="mx-auto flex max-w-7xl flex-col items-start gap-5 px-4 pt-8 pb-6 md:items-center md:px-8 md:pt-12 md:text-center">
            <h1 className="max-w-[16ch] text-4xl font-extrabold tracking-tight text-balance md:text-6xl">
              Everything you study with, on one desk
            </h1>
            <p className="max-w-[45ch] text-lg text-pretty">
              A calendar, a task board, a focus timer, notes and a journal that work together.
            </p>
            <CreateAccount />
            <p className="text-sm">Sign up with Google, GitHub or an email address.</p>
          </div>
          <Desk />
        </div>
        <div className="mx-auto grid max-w-7xl gap-3 p-3 md:gap-5 md:p-8 lg:grid-cols-2">
          <Feature
            id="calendar"
            icon={CalendarArt}
            title="Every deadline on one page"
            text="Upload the calendar file from Canvas. Pick what matters and turn it into tasks."
            className="bg-feature-calendar text-feature-foreground"
          >
            <ImportExample />
          </Feature>
          <Feature
            id="tasks"
            icon={TasksArt}
            title="A board for what’s left"
            text="Tags, due dates and checklists on cards you can move."
            className="bg-feature-tasks text-feature-foreground"
          >
            <BoardExample />
          </Feature>
          <Feature
            id="focus"
            icon={FocusArt}
            title="One task, one page, one timer"
            text="The menu goes away while you work. When you stop, leave yourself the first step for next time."
            className="bg-feature-focus lg:col-span-2"
          >
            <FocusExample />
          </Feature>
          <Feature
            id="notes"
            icon={NotesArt}
            title="Notes that save themselves"
            text="Write in plain text or Markdown. A copy stays on your device if the connection drops."
            className="bg-feature-notes"
          >
            <NoteExample title="Causes of the Cold War">
              <p>Yalta and Potsdam left Germany divided.</p>
              <p>The atomic bomb changed what each side feared.</p>
            </NoteExample>
          </Feature>
          <Feature
            id="journal"
            icon={JournalArt}
            title="A few lines about today"
            text="Entries number and date themselves. Add a mood if you like."
            className="bg-feature-journal text-feature-foreground"
          >
            <JournalExample />
          </Feature>
        </div>
        <section aria-labelledby="start-title" className="bg-desk-wall">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-4 py-12 md:flex-row md:items-center md:px-8">
            <div className="flex flex-col gap-3">
              <h2 id="start-title" className="text-3xl font-extrabold tracking-tight">
                Pull up a chair
              </h2>
              <p className="text-lg">Free to use. Other people can’t see your work.</p>
            </div>
            <CreateAccount />
          </div>
        </section>
      </main>
      <footer className="bg-desk-wood text-feature-foreground">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4 py-3 md:px-8">
          <p translate="no" className="text-sm font-extrabold">
            Simply Study
          </p>
          <TextLink href="/login" prefetch={false} className="min-h-11">
            Sign in
          </TextLink>
        </div>
      </footer>
    </>
  );
}

function CreateAccount() {
  return (
    <Button asChild size="lg" className="text-base">
      <Link href="/sign-up" prefetch={false}>
        Create an account
      </Link>
    </Button>
  );
}
