"use client";

import Link from "next/link";

// Every sentence on this page is a claim about what the code does. Change the
// page in the same pull request as anything that stores or sends data;
// lib/privacy-claims.test.ts catches new storage keys and event types.

const BROWSER_DATA: [string, string][] = [
  ["Your answers, including text taken from uploaded files", "ai-readiness-assessment"],
  ["The names of files you uploaded (never sent anywhere)", "ai-readiness-document-names"],
  ["Your report, a rating of how realistic your answers looked, and (administrators only) quality check results", "other entries starting ai-readiness-"],
  ["A random ID, when it was made, how you moved through the form, and the step you were on", "other entries starting ai-readiness-"],
  ["Your sign-in: the access code in plain text, your role, and that you are signed in", "accessCode, userRole, authenticated"],
  ["That you have seen the welcome screen", "seen-welcome"],
];

const OUTSIDE_SERVICES: [string, string][] = [
  ["Anthropic (Claude AI models)", "Your answers and the text of uploaded files, to score them, plan web searches, and write and check the report. A scanned PDF is sent as the file itself."],
  ["OpenAI", "Your answers, the text of uploaded files and the finished report, for an automated quality check. Also short lookups, one with your organization's name, sector and scope, to find relevant research in the tool's library."],
  ["Tavily (web search)", "Search queries that include your organization's name, sector and location, and others that AI writes from your answers."],
  ["Vercel (hosting)", "Hosts the site, so everything you send passes through it, along with your IP address. Its logs record requests, timings, counts and errors."],
  ["Supabase (database)", "The records listed in the next section. It also runs the library lookups above, one of which includes your organization's name; that lookup is not saved."],
  ["Upstash (request limits)", "Your IP address and the random ID, to stop anyone running up costs with repeated requests."],
  ["Sentry (error reports, when the site's owner has set it up)", "When something breaks: the kind of error, where in the code, the page address, your browser type and the first 120 characters of the error message. Request bodies, cookies and the access code are removed before sending. For one page load in ten, also how long it took."],
];

const EVENTS: [string, string][] = [
  ["assessment_started", "You opened the assessment"],
  ["assessment_step_reached", "Which step you viewed"],
  ["assessment_completed", "You finished the form. When the report is written, the server adds a second record: outcome, duration, AI usage counts, how much research was used, and how you filled in the form"],
  ["assessment_error", "Writing the report failed or was stopped: when, how long, and the first 120 characters of any error message"],
  ["report_started", "Report writing began"],
  ["report_completed", "Duration, report length, and whether it was cut short"],
  ["report_error", "Duration and the first 120 characters of the error message"],
  ["judge_triggered", "The quality check started"],
  ["judge_completed", "The quality check finished: duration, scores and how many problems it labelled"],
  ["judge_error", "The quality check failed: duration and the first 120 characters of the error message"],
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-10">
      <h2 className="text-lg font-bold text-slate-900 mb-4">{title}</h2>
      {children}
    </section>
  );
}

function Text({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-slate-600 leading-relaxed mb-3">{children}</p>;
}

function Table({ headings, rows, code }: { headings: [string, string]; rows: [string, string][]; code?: 0 | 1 }) {
  const cell = (column: 0 | 1) =>
    `px-3 sm:px-4 py-2.5 align-top ${column === 0 ? "text-slate-700" : "text-slate-500"} ${
      code === column ? "font-mono text-xs break-all" : ""
    }`;
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden mb-3">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-100">
            {headings.map((heading) => (
              <th key={heading} className="text-left px-3 sm:px-4 py-2.5 font-semibold text-slate-700">{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map(([first, second]) => (
            <tr key={first}>
              <td className={cell(0)}>{first}</td>
              <td className={cell(1)}>{second}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Key = ({ children }: { children: React.ReactNode }) => (
  <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded font-mono">{children}</code>
);

export default function PrivacyPage() {
  return (
    <div className="flex-1 flex flex-col bg-white">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700">
        <div className="max-w-3xl mx-auto px-3 sm:px-4 lg:px-8 py-3 sm:py-4 flex items-center justify-between">
          <Link
            href="/"
            className="text-base font-bold text-white tracking-tight hover:text-blue-100 transition-colors"
          >
            AI Readiness Diagnostic
          </Link>
          <Link
            href="/"
            className="text-xs text-blue-200 hover:text-white transition-colors"
          >
            Back to home
          </Link>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-3 sm:px-4 lg:px-8 py-6 sm:py-8 lg:py-10">
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-slate-900 tracking-tight mb-2">
            Privacy &amp; Data Practices
          </h1>
          <p className="text-slate-500 mb-10">
            What this tool does with your information.
          </p>

          {/* Core principle */}
          <section className="mb-10">
            <div className="px-5 py-4 bg-blue-50 border border-blue-100 rounded-xl">
              <p className="text-sm text-blue-800 leading-relaxed font-medium">
                Your answers and report are saved in your browser. To write and check the report, our server and outside AI and search services process them. We keep records about each run, such as what happened, how long it took and quality scores.
              </p>
            </div>
          </section>

          <Section title="Saved in your browser">
            <Text>The tool saves these in your browser&apos;s local storage, for this website only.</Text>
            <Table headings={["What", "Stored as"]} rows={BROWSER_DATA} code={1} />
            <Text>
              An uploaded file goes to our server to have its text read. We do not save the file.
            </Text>
            <Text>
              Starting a new assessment removes your previous answers and report. <strong>Save &amp; sign out</strong> removes your sign-in, the access code included, and leaves your answers and report in this browser.
            </Text>
            <Text>
              <strong>To remove everything,</strong> delete this website&apos;s data in your browser settings (often called cookies and site data). Or open developer tools, go to Application (Storage in Firefox) &gt; Local Storage, and delete every entry for this site, including <Key>accessCode</Key>, <Key>userRole</Key>, <Key>authenticated</Key> and <Key>seen-welcome</Key>, not only those starting <Key>ai-readiness-</Key>. On a shared computer, do this when you finish.
            </Text>
          </Section>

          <Section title="Outside services that receive information">
            <Text>Each handles what it receives under its own terms.</Text>
            <Table headings={["Service", "What it gets"]} rows={OUTSIDE_SERVICES} />
          </Section>

          <Section title="What we save in our database">
            <Text>
              The database does not keep a copy of your answers, uploaded files or report, and does not store your IP address. There are no user accounts and no email sign-up.
            </Text>
            <Text>
              <strong>Usage events.</strong> Each carries the random ID from your browser, the time, your country and your browser family (for example, Chrome).
            </Text>
            <Table headings={["Event", "What it records"]} rows={EVENTS} code={0} />
            <Text>
              <strong>How you filled in the form.</strong> Time on each step, counts of edits and pastes, the length of each field, and how often you went back or switched windows.
            </Text>
            <Text>
              <strong>Quality results.</strong> For each checked report: the random ID, scores and pass/fail checks, labels for what went wrong (described below), counts worked out from the report before it is discarded (such as its word count and number of recommendations), which AI models and instruction versions were used, whether the answers looked realistic, automatic flags for placeholder text,.
            </Text>
          </Section>

          {/* How the quality evaluator works */}
          <Section title="How the quality evaluator works">
            <Text>
              After your report is generated, an automated quality evaluator (a separate AI model, from OpenAI) reads it alongside your answers to assess how well the tool performed. This happens in the background and does not change your report.
            </Text>
            <Text>
              The evaluator produces structured numeric scores and pass/fail checks — these are stored server-side for quality monitoring. The evaluator&apos;s written reasoning (which may reference report content) is <strong>never persisted server-side</strong>. It exists only in memory during the evaluation call and is discarded immediately after scores are extracted.
            </Text>
            <Text>
              The evaluator also labels what went wrong, choosing only from a fixed list of labels (for example &ldquo;over length&rdquo;) and report section numbers. These labels are saved; none of the evaluator&apos;s own words are. When the same label keeps coming up, a note written by the tool&apos;s maker (not by an AI) can be added to the tool&apos;s instructions for later reports.
            </Text>
          </Section>

          <Section title="How long it is kept">
            <Text>
              Browser data stays until you remove it. Database records are kept indefinitely, to run and improve the tool. How long the outside services keep what they receive is set by their terms.
            </Text>
          </Section>

          <Section title="Cookies">
            <Text>
              Visitors get no cookies from this tool, and it uses no advertising or analytics cookies. Signing in uses the browser storage described above. The one cookie, <Key>nyw_maintenance_bypass</Key>, is set only when the site owner unlocks the site while it is closed for maintenance, and lasts 30 days.
            </Text>
          </Section>

          <Section title="Questions?">
            <Text>
              If you have questions about how your data is handled, ask the person who gave you your access code.
            </Text>
          </Section>

          {/* Footer */}
          <div className="pt-8 border-t border-slate-200">
            <p className="text-xs text-slate-400">
              Last updated: December 3, 2026
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
