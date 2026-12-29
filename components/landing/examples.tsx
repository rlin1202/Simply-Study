import { CalendarIcon, CheckIcon, PauseIcon, PlayIcon, SquareIcon } from "lucide-react";

import { CalendarArt, JournalArt, NotesArt } from "@/components/illustrations/section-icons";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Panel } from "@/components/ui/panel";

/*
 * Pictures of the app with made-up content. They are built from the app's own parts, so they
 * follow its colors and both themes. Nothing in them works, so they hold no real buttons, and
 * <Feature> hides them from screen readers. The text next to them says the same.
 */

type Tag = { name: string; variant: BadgeVariant };
const BIOLOGY: Tag = { name: "Biology", variant: "success" };
const EXAM: Tag = { name: "Exam", variant: "danger" };

function Title({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex min-w-0 items-center gap-2 text-lg font-extrabold">
      {icon}
      {children}
    </p>
  );
}

function Saved() {
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
      <CheckIcon className="size-3.5" />
      Saved
    </span>
  );
}

export function ImportExample() {
  const events = [
    ["Biology midterm", "Thu, Jan 14"],
    ["Biology review session", "Thu, Jan 14, 3 PM"],
    ["Lab report due", "Wed, Jan 13"],
  ];
  return (
    <Card className="gap-0">
      <Title icon={<CalendarArt />}>Import canvas.ics</Title>
      <div className="mt-3 divide-y divide-border border-t border-border text-sm">
        {events.map(([name, when]) => (
          <p key={name} className="flex items-center gap-3 py-2">
            <span className="flex size-4 shrink-0 items-center justify-center rounded-sm bg-primary text-primary-foreground">
              <CheckIcon className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1 font-bold">{name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{when}</span>
          </p>
        ))}
      </div>
    </Card>
  );
}

function Column({ name, count, children }: { name: string; count: number; children: React.ReactNode }) {
  return (
    <Panel>
      <p className="flex justify-between px-2 pt-1 text-sm font-bold">
        {name}
        <span className="text-muted-foreground tabular-nums">{count}</span>
      </p>
      {children}
    </Panel>
  );
}

function Task({ title, tags, due }: { title: string; tags: Tag[]; due: string }) {
  return (
    <Card className="gap-2">
      <p className="text-base font-bold">{title}</p>
      <div className="flex flex-wrap items-center gap-2">
        {tags.map(({ name, variant }) => (
          <Badge key={name} variant={variant}>
            {name}
          </Badge>
        ))}
        <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
          <CalendarIcon className="size-3.5" />
          {due}
        </span>
      </div>
    </Card>
  );
}

export function BoardExample() {
  return (
    <div className="grid gap-3 text-foreground sm:grid-cols-2">
      <Column name="To-Do" count={1}>
        <Task title="Write lab report on enzyme activity" tags={[BIOLOGY]} due="Jan 13" />
      </Column>
      <Column name="In-Progress" count={1}>
        <Task title="Study for the biology midterm" tags={[BIOLOGY, EXAM]} due="Jan 14" />
      </Column>
    </div>
  );
}

function TimerExample() {
  return (
    <Card className="text-center">
      <div>
        <p className="text-lg font-extrabold">Work</p>
        <p className="text-7xl font-extrabold tracking-tight tabular-nums">24:59</p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <span className={buttonVariants()}>
          <PauseIcon />
          Pause
        </span>
        <span className={buttonVariants({ variant: "outline" })}>
          <SquareIcon />
          End session
        </span>
      </div>
      <div className="border-t border-border pt-3 text-left text-sm">
        <p className="text-muted-foreground">Task</p>
        <p className="font-bold">Study for the biology midterm</p>
      </div>
    </Card>
  );
}

function ResumeExample() {
  return (
    <Card>
      <Title>Pick up where you left off</Title>
      <div className="flex flex-col gap-1 text-sm">
        <p>
          <span className="text-muted-foreground">First step next time:</span> redo practice
          question 4
        </p>
        <p>
          <span className="text-muted-foreground">Where I stopped:</span> the end of the Krebs cycle
          slides
        </p>
      </div>
      <span className={buttonVariants({ className: "self-start" })}>
        <PlayIcon />
        Start focus
      </span>
    </Card>
  );
}

export function FocusExample() {
  return (
    <div className="grid items-start gap-3 lg:grid-cols-3">
      <TimerExample />
      <NoteExample title="Enzyme kinetics">
        <p>Enzymes speed up a reaction by lowering its activation energy.</p>
        <p>Km is the substrate concentration at half of Vmax.</p>
      </NoteExample>
      <ResumeExample />
    </div>
  );
}

export function NoteExample({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="gap-3">
      <div className="flex items-center justify-between gap-3">
        <Title icon={<NotesArt />}>{title}</Title>
        <Saved />
      </div>
      <div className="flex flex-col gap-2 text-base">{children}</div>
    </Card>
  );
}

export function JournalExample() {
  return (
    <Card className="gap-3">
      <div className="flex items-center justify-between gap-3">
        <Title icon={<JournalArt />}>Entry #12</Title>
        <span className="text-xs text-muted-foreground tabular-nums">Jan 11, 2027</span>
      </div>
      <p className="text-base">
        The Krebs cycle finally makes sense. Starting with the easy questions helped.
      </p>
      <p className="text-xs text-muted-foreground">Daily check-in · Mood 4/5</p>
    </Card>
  );
}
