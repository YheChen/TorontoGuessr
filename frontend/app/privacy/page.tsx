import type { Metadata } from "next";
import Link from "next/link";
import { AdChoices } from "@/components/site/ad-consent";
import {
  LegalPage,
  LegalSection,
  PrivacyEmail,
} from "@/components/site/legal-page";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What TorontoGuessr collects when you play, who processes it, and how to delete your account or get a copy of your data.",
};

const sections = [
  ["who", "Who runs this site"],
  ["collect", "What we collect"],
  ["use", "Why we use it"],
  ["processors", "Who else handles it"],
  ["advertising", "Advertising"],
  ["storage", "Cookies and browser storage"],
  ["public", "What other players see"],
  ["retention", "How long we keep it"],
  ["delete", "Delete your account"],
  ["rights", "Your rights"],
  ["international", "Visitors outside Canada"],
  ["children", "Children"],
  ["changes", "Changes and contact"],
] as const;

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      intro="You can play without an account, an email address or a real name. This page explains what the site collects anyway, who helps us process it, and how to have it removed."
      sections={sections}
    >
      <LegalSection id="who" heading="Who runs this site">
        <p>
          TorontoGuessr (torontoguessr.ca) is run by Yanzhen Chen in Toronto,
          Canada, who is responsible for the personal information it handles.
          Write to <PrivacyEmail /> with any question or request.
        </p>
      </LegalSection>

      <LegalSection id="collect" heading="What we collect">
        <ul>
          <li>
            <strong>Games.</strong> Your guesses, distances, scores, game mode
            and the times you started and finished, plus the leaderboard name
            you type, if any. This applies to guests too.
          </li>
          <li>
            <strong>Accounts, if you save your progress.</strong> A random
            account ID, your display name, your streaks and the date you last
            played. If you add an email address, we keep it so you can sign in
            with an emailed link. There are no passwords, and we don’t use
            Google, Apple or social sign-in.
          </li>
          <li>
            <strong>Multiplayer rooms.</strong> The name you enter, your guesses
            and scores, when you joined, and when you were last connected. Your
            browser holds a room key, and we store only a scrambled (hashed)
            copy of it.
          </li>
          <li>
            <strong>Fair play signals.</strong> When you start a game we turn
            your IP address, and a random ID kept in your browser, into codes
            that change every day. We store the codes with the game, never the
            address or the ID. They let us spot someone replaying the daily
            challenge or flooding the leaderboard, and they can’t be used to
            follow you from one day to the next.
          </li>
          <li>
            <strong>Technical information.</strong> Our hosting provider logs
            requests, including IP address, browser type and the page asked for.
            We also use your IP address briefly, in memory, to limit how fast
            anyone can send requests.
          </li>
        </ul>
        <p>
          We never ask for your device’s location. The only places we record are
          the pins you drop.
        </p>
      </LegalSection>

      <LegalSection id="use" heading="Why we use it">
        <ul>
          <li>To run games, rooms, streaks, history and leaderboards.</li>
          <li>To sign you in and send the sign-in emails you ask for.</li>
          <li>To prevent cheating, spam and abuse.</li>
          <li>
            To count visits and find slow or broken pages, using totals rather
            than profiles of people.
          </li>
          <li>To show ads, only if you allow them.</li>
        </ul>
        <p>We don’t sell your information for money, and we don’t send marketing email.</p>
      </LegalSection>

      <LegalSection id="processors" heading="Who else handles it">
        <p>These companies process information for us or alongside us:</p>
        <ul>
          <li>
            <strong>Vercel</strong> hosts the site and the game server, keeps
            server logs, and measures page speed with Speed Insights.{" "}
            <a href="https://vercel.com/legal/privacy-policy">Vercel privacy</a>
          </li>
          <li>
            <strong>Supabase</strong> stores the game database, runs sign-in and
            carries live room updates.{" "}
            <a href="https://supabase.com/privacy">Supabase privacy</a>
          </li>
          <li>
            <strong>Google Maps Platform</strong> provides the maps and Street
            View. When you open a game or a room, your browser connects to
            Google directly and Google receives your IP address, browser details
            and how you use the map, under the{" "}
            <a href="https://policies.google.com/privacy">
              Google Privacy Policy
            </a>
            . Google may use cookies for this.
          </li>
          <li>
            <strong>Umami</strong> counts page views without cookies. It sees
            the page address, the site that sent you, browser, device type,
            language and approximate country or city.{" "}
            <a href="https://umami.is/privacy">Umami privacy</a>
          </li>
          <li>
            <strong>Cloudflare Turnstile</strong> checks that you’re a person
            when you sign in or save your progress.{" "}
            <a href="https://www.cloudflare.com/turnstile-privacy-policy/">
              Turnstile privacy
            </a>
          </li>
          <li>
            <strong>Google AdSense and Google Ads</strong> show ads, only after
            you allow them. See the next section.
          </li>
        </ul>
        <p>
          We may also disclose information if the law requires it, or if it’s
          needed to protect players or the site.
        </p>
      </LegalSection>

      <LegalSection id="advertising" heading="Advertising">
        <p>
          We use Google AdSense, and may use other Google ad services, to help
          pay for the maps. No ad code loads and no ad cookies are set until you
          choose “Allow ads”. We ask everyone, wherever they live.
        </p>
        <p>If you allow ads:</p>
        <ul>
          <li>
            Google and other ad companies may use cookies and similar
            identifiers to show ads based on your earlier visits to this site
            and others, to limit repeats, and to measure results.
          </li>
          <li>
            <strong>Personalized ads</strong> draw on your past activity.{" "}
            <strong>Non-personalized ads</strong> draw on things like the page
            you’re on and your rough location. They still use cookies to limit
            repeats, count views and prevent fraud.
          </li>
          <li>
            You can turn personalized ads off in{" "}
            <a href="https://myadcenter.google.com/">Google’s My Ad Center</a>,
            and opt out of many other companies at{" "}
            <a href="https://optout.aboutads.info/">aboutads.info</a>,{" "}
            <a href="https://youradchoices.ca/">youradchoices.ca</a> or{" "}
            <a href="https://www.youronlinechoices.eu/">
              youronlinechoices.eu
            </a>
            .
          </li>
          <li>
            Google explains{" "}
            <a href="https://policies.google.com/technologies/partner-sites">
              how it uses information from sites that use its services
            </a>{" "}
            and{" "}
            <a href="https://business.safety.google/privacy/">
              how its business services handle data
            </a>
            .
          </li>
        </ul>
        <p>
          If your browser sends a Global Privacy Control signal, we treat it as
          a “no”. You can change your answer here at any time:
        </p>
        <div id="ad-choices">
          <AdChoices />
        </div>
      </LegalSection>

      <LegalSection id="storage" heading="Cookies and browser storage">
        <p>
          The site itself sets no cookies. It keeps these in your browser’s
          local storage, on your device:
        </p>
        <ul>
          <li>your sign-in session, if you have an account</li>
          <li>your streak and the leaderboard name you used last</li>
          <li>the day you last played the daily challenge</li>
          <li>a random browser ID, used for the fair play codes above</li>
          <li>keys for the multiplayer rooms you’re in</li>
          <li>your colour theme, map theme and ad choice</li>
        </ul>
        <p>
          Clearing this site’s data in your browser removes all of them. Google
          Maps, Cloudflare Turnstile and, if you allow them, Google’s ad services
          may set their own cookies.
        </p>
      </LegalSection>

      <LegalSection id="public" heading="What other players see">
        <p>
          The leaderboard is public. It shows a name, score and date for finished
          games. Guests who don’t enter a name appear as “Guest” and a number.
          People in your multiplayer room see the name you entered, your pins
          and your scores. Please don’t use your real name if you’d rather not
          have it shown. Your email address is never public.
        </p>
      </LegalSection>

      <LegalSection id="retention" heading="How long we keep it">
        <ul>
          <li>
            <strong>Accounts</strong> stay until you delete them. We may remove
            guest accounts that haven’t been used for a long time.
          </li>
          <li>
            <strong>Finished games</strong>, with their daily codes, stay for as
            long as the leaderboard and statistics run.
          </li>
          <li>
            <strong>Multiplayer rooms</strong> expire about six hours after they
            were opened or last restarted. Expired rooms are cleared out as
            people open new ones.
          </li>
          <li>
            <strong>Server logs, analytics and backups</strong> follow the
            retention periods of the companies listed above.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="delete" heading="Delete your account">
        <p>
          Open <Link href="/me">your account page</Link> while signed in and
          choose <strong>Delete account</strong>. It takes effect right away:
        </p>
        <ul>
          <li>
            Your email address, display name, streaks and sign-in are erased.
          </li>
          <li>
            Your past games stay in the statistics, but they lose your name, the
            link to your account and the daily codes. On the leaderboard they
            appear under “Guest” and a number.
          </li>
        </ul>
        <p>
          If you can’t sign in, email <PrivacyEmail /> from the address on the
          account. If you played without an account and want a leaderboard entry
          renamed or removed, send us the name, score and date.
        </p>
      </LegalSection>

      <LegalSection id="rights" heading="Your rights">
        <p>
          Under Canada’s privacy law, PIPEDA, you can ask what we hold about you,
          get a copy, have mistakes corrected, and withdraw your consent. Email{" "}
          <PrivacyEmail /> to do any of these, including to request an export of
          your account and games. We reply within 30 days and may first ask you
          to show that the account is yours.
        </p>
        <p>
          If you’re not happy with our answer, you can complain to the{" "}
          <a href="https://www.priv.gc.ca/en/report-a-concern/">
            Office of the Privacy Commissioner of Canada
          </a>
          .
        </p>
      </LegalSection>

      <LegalSection id="international" heading="Visitors outside Canada">
        <p>
          The companies above may store and process information in the United
          States and other countries, where local authorities may be able to
          access it under local law.
        </p>
        <p>
          <strong>In the EEA, the UK and Switzerland</strong>, you can also
          object to or restrict how we use your information, ask for it in a
          portable format, and complain to your local data protection authority.
          We rely on our agreement with you to run games and accounts, on our
          legitimate interests to keep the game fair, secure and working, and on
          your consent for ads.
        </p>
        <p>
          <strong>In California and other US states</strong>, you may have the
          right to know, correct and delete your information, and to opt out of
          its sale or of sharing it for targeted ads. Personalized ads can count
          as sharing. They’re off unless you allow them, and{" "}
          <a href="#ad-choices">the control above</a> turns them off again. We
          won’t treat you differently for using any of these rights.
        </p>
      </LegalSection>

      <LegalSection id="children" heading="Children">
        <p>
          TorontoGuessr isn’t directed at children under 13, and we don’t
          knowingly collect their personal information. If you think a child has
          given us some, email us and we’ll delete it.
        </p>
      </LegalSection>

      <LegalSection id="changes" heading="Changes and contact">
        <p>
          We’ll update this page when what we do changes, and change the date at
          the top. Questions go to <PrivacyEmail />. The rules for playing are
          in our <Link href="/terms">terms of use</Link>.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
