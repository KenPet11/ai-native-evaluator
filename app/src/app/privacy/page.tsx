"use client";

import Link from "next/link";

// Every sentence on this page is a claim about what the code does. Change the
// page in the same pull request as anything that stores or sends data;
// lib/privacy-claims.test.ts catches new storage keys and event types.

const BROWSER_DATA: [string, string][] = [
  ["Your answers, including text taken from uploaded files", "ai-native-evaluator-answers"],
  ["The names of files you uploaded (never sent anywhere)", "ai-native-evaluator-document-names"],
  ["Your report and, for administrators only, the quality check's results", "other entries starting ai-native-evaluator-"],
  ["A random ID, the step you were on, and that you have seen the welcome screen", "other entries starting ai-native-evaluator-"],
  ["That you pressed Generate report, until the report page reads it (session storage, which the browser clears when the tab closes)", "ai-native-evaluator-generate-request"],
  ["Your sign-in: the access code in plain text, your role, and that you are signed in", "accessCode, userRole, authenticated"],
];

const OUTSIDE_SERVICES: [string, string][] = [
  ["Anthropic (Claude AI models)", "Your answers and the text of uploaded files, to answer each test, plan web searches and write the report. A scanned PDF is sent as the file itself, to read its text."],
  ["OpenAI", "Your answers, the text of uploaded files and the finished report, for an automated quality check. It is asked not to store them, though, as with any request to OpenAI, its abuse-monitoring logs can keep them for up to 30 days. Also short lookups, made from the wording of the tests your venture did not meet, to find the relevant passages in the course's chapters. These hold none of your words."],
  ["Tavily (web search)", "Search queries about your venture's market, made from what it does and who it serves, and the names of any competitors you list."],
  ["Vercel (hosting)", "Hosts the site, so everything you send passes through it, along with your IP address. Its logs record requests, timings, counts and errors."],
  ["Supabase (database)", "The records listed in the next section. It also runs the chapter lookups above; the lookups are not saved."],
  ["Upstash (request limits, when the site's owner has set it up)", "Your IP address and the random ID, to stop anyone running up costs with repeated requests."],
  ["Sentry (error reports, when the site's owner has set it up)", "When something breaks: the kind of error, where in the code, the page address, your browser type and the first 120 characters of the error message. Request bodies, cookies and the access code are removed before sending. For one page load in ten, also how long it took."],
];

const EVENTS: [string, string][] = [
  ["assessment_started", "You opened the form"],
  ["assessment_step_reached", "Which step you viewed"],
  ["assessment_completed", "You asked for the report. When it is written, the server adds a second record: outcome, duration and AI usage counts"],
  ["assessment_error", "Writing the report failed or was stopped: when, how long, and the first 120 characters of any error message"],
  ["report_started", "Report writing began"],
  ["report_completed", "Duration, and whether the report's words were cut short"],
  ["report_error", "Duration and the first 120 characters of the error message"],
  ["judge_triggered", "The quality check started"],
  ["judge_completed", "The quality check finished: duration, how many rules passed, and how often it agreed with the evaluator"],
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
            AI native evaluator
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
                Your answers and report are saved in your browser. To write and check the report, our server and outside AI and search services process them. We keep records about each run, such as each test&apos;s verdict, how long it took and the quality check&apos;s results, but never your words.
              </p>
            </div>
          </section>

          <Section title="Saved in your browser">
            <Text>The tool saves these in your browser&apos;s local storage, for this website only, except the one marked session storage.</Text>
            <Table headings={["What", "Stored as"]} rows={BROWSER_DATA} code={1} />
            <Text>
              An uploaded file goes to our server to have its text read. We do not save the file.
            </Text>
            <Text>
              Starting a new assessment removes your previous answers and report. <strong>Save &amp; sign out</strong> removes your sign-in, the access code included, and leaves your answers and report in this browser.
            </Text>
            <Text>
              <strong>To remove everything,</strong> delete this website&apos;s data in your browser settings (often called cookies and site data). Or open developer tools, go to Application (Storage in Firefox) &gt; Local Storage, and delete every entry for this site: those starting <Key>ai-native-evaluator-</Key>, and <Key>accessCode</Key>, <Key>userRole</Key> and <Key>authenticated</Key>. On a shared computer, do this when you finish.
            </Text>
          </Section>

          <Section title="Outside services that receive information">
            <Text>Each handles what it receives under its own terms.</Text>
            <Table headings={["Service", "What it gets"]} rows={OUTSIDE_SERVICES} />
          </Section>

          <Section title="What we save in our database">
            <Text>
              The database does not keep a copy of your answers, your venture&apos;s name or description, uploaded files or the report, and does not store your IP address. There are no user accounts and no email sign-up.
            </Text>
            <Text>
              <strong>Usage events.</strong> Each carries the random ID from your browser, the time, your country and your browser family (for example, Chrome).
            </Text>
            <Table headings={["Event", "What it records"]} rows={EVENTS} code={0} />
            <Text>
              <strong>Results.</strong> For each report: the random ID; which tests applied; each test&apos;s verdict (yes, no or unconfirmed) and your own read of it (yes, no or not sure); each dimension&apos;s verdict; how many tests were met, whether the venture is AI native, and how many answers could not be matched to your words; whether the report&apos;s words were cut short; how many web searches and chapter passages were used; the quality check&apos;s pass or fail on each of its rules, its own verdict on each test and how often it agreed with the evaluator; which AI models and instruction versions were used; and how long it took. No quotes, evidence or questions from the report are saved.
            </Text>
          </Section>

          <Section title="How the quality check works">
            <Text>
              After your report is written, a separate AI model from OpenAI checks it in the background against ten yes/no rules, such as whether every Yes rests on words of yours that show it running today. It also answers the tests itself from your answers, without seeing the report, to see where it agrees with the evaluator. It does not change your report, and you are not shown its results.
            </Text>
            <Text>
              Only pass or fail for each rule, its verdict on each test and the agreement are saved. None of the check&apos;s own words are: its notes on any rule it failed go only to an administrator&apos;s screen, and are kept only in that administrator&apos;s browser.
            </Text>
          </Section>

          <Section title="How long it is kept">
            <Text>
              Browser data stays until you remove it. Database records are kept indefinitely, to run and improve the tool. How long the outside services keep what they receive is set by their terms.
            </Text>
          </Section>

          <Section title="Cookies">
            <Text>
              Visitors get no cookies from this tool, and it uses no advertising or analytics cookies. Signing in uses the browser storage described above. The one cookie, <Key>evaluator_maintenance_bypass</Key>, is set only when the site owner unlocks the site while it is closed for maintenance, and lasts 30 days.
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
