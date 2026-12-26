import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalPage,
  LegalSection,
  PrivacyEmail,
} from "@/components/site/legal-page";

export const metadata: Metadata = {
  title: "Terms of use",
  description:
    "The rules for playing TorontoGuessr: fair play, names, Google Maps content, and what we can and can’t promise.",
};

const sections = [
  ["agreement", "Agreeing to these terms"],
  ["accounts", "Accounts"],
  ["fair-play", "Fair play"],
  ["names", "Names and moderation"],
  ["google-maps", "Google Maps and Street View"],
  ["independence", "Independence and trademarks"],
  ["content", "Our content and yours"],
  ["ads", "Ads and other sites"],
  ["warranty", "No warranties"],
  ["liability", "Limits on liability"],
  ["law", "Governing law"],
  ["changes", "Changes and contact"],
] as const;

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      intro="TorontoGuessr is a free game run by one person. These are the rules for using it, and what you can and can’t expect in return."
      sections={sections}
    >
      <LegalSection id="agreement" heading="Agreeing to these terms">
        <p>
          By using torontoguessr.ca you agree to these terms and to our{" "}
          <Link href="/privacy">privacy policy</Link>. If you don’t agree, please
          don’t use the site. If you’re under the age of majority where you live,
          ask a parent or guardian first. The site isn’t meant for children under
          13.
        </p>
      </LegalSection>

      <LegalSection id="accounts" heading="Accounts">
        <p>
          You don’t need an account to play. If you make one, keep your email
          account secure, since anyone who can open your sign-in links can use
          it. An account without an email address exists only in the browser you
          made it in, and we can’t recover it if you sign out or clear your data.
          You can <Link href="/privacy#delete">delete your account</Link> at any
          time.
        </p>
      </LegalSection>

      <LegalSection id="fair-play" heading="Fair play">
        <p>Please don’t:</p>
        <ul>
          <li>
            cheat, including by reading answers out of the site’s traffic,
            replaying the daily challenge for a better score, or working with
            others to share its answers
          </li>
          <li>
            use bots, scripts or other automated tools to play, post scores or
            open rooms
          </li>
          <li>
            scrape, download, cache or bulk-collect Street View images, map
            content, panorama IDs or game locations
          </li>
          <li>
            overload, probe or break into the site, or get around its limits
          </li>
          <li>harass other players, or use the site for anything illegal</li>
        </ul>
      </LegalSection>

      <LegalSection id="names" heading="Names and moderation">
        <p>
          Display names, leaderboard names and room names are visible to others.
          Don’t use one that is hateful, sexual, harassing or misleading, that
          impersonates a person or organization, that reveals someone’s private
          information, or that infringes someone’s rights.
        </p>
        <p>
          We may, at our discretion and without notice, refuse, rename, hide or
          remove any name, score or leaderboard entry, and suspend or ban any
          account or player, including for suspected cheating. To ask us to look
          again, or to report a name, email <PrivacyEmail />.
        </p>
      </LegalSection>

      <LegalSection id="google-maps" heading="Google Maps and Street View">
        <p>
          The game includes Google Maps features and content. Your use of them is
          subject to the current versions of the{" "}
          <a href="https://maps.google.com/help/terms_maps/">
            Google Maps/Google Earth Additional Terms of Service
          </a>{" "}
          and the{" "}
          <a href="https://policies.google.com/privacy">
            Google Privacy Policy
          </a>
          . Map data and Street View imagery belong to Google and its suppliers.
          We don’t control what they show, and it may be out of date. To report
          an image, use “Report a problem” inside Street View.
        </p>
      </LegalSection>

      <LegalSection id="independence" heading="Independence and trademarks">
        <p>
          TorontoGuessr is an independent fan and city trivia project. It is{" "}
          <strong>
            not affiliated with, endorsed by, or sponsored by GeoGuessr AB,
            Google LLC, or the City of Toronto
          </strong>
          . GeoGuessr, Google, Google Maps, Street View and other names, logos
          and landmarks belong to their owners. We use them only to describe the
          game and the places in it.
        </p>
      </LegalSection>

      <LegalSection id="content" heading="Our content and yours">
        <p>
          The game’s own design, text, artwork and code belong to TorontoGuessr
          or its licensors. You may share your results and links to your games.
          You keep any rights you have in a name you enter, and you allow us to
          store and display it as part of the game.
        </p>
      </LegalSection>

      <LegalSection id="ads" heading="Ads and other sites">
        <p>
          The site may show ads, marked “Advertisement”, and links to other
          sites. We don’t control or endorse them, and their own terms apply.
        </p>
      </LegalSection>

      <LegalSection id="warranty" heading="No warranties">
        <p>
          The site is provided “as is” and “as available”. To the fullest extent
          the law allows, we make no warranties or conditions of any kind,
          express or implied, including about merchantability, fitness for a
          particular purpose, accuracy or non-infringement. We don’t promise
          that the site will always be available, or that scores, streaks or
          accounts won’t be lost. Don’t rely on it for navigation or safety.
        </p>
      </LegalSection>

      <LegalSection id="liability" heading="Limits on liability">
        <p>
          To the fullest extent the law allows, TorontoGuessr and the person who
          runs it are not liable for any indirect, incidental, special,
          consequential or punitive damages, or for lost data or profits, arising
          from your use of the site. Our total liability for all claims is
          limited to CA$50. Some places don’t allow some of these limits, and
          nothing here takes away rights you have by law as a consumer.
        </p>
      </LegalSection>

      <LegalSection id="law" heading="Governing law">
        <p>
          These terms are governed by the laws of Ontario and the federal laws of
          Canada that apply there, and disputes go to the courts of Ontario. If
          you’re a consumer, you keep the protection of the mandatory laws where
          you live.
        </p>
      </LegalSection>

      <LegalSection id="changes" heading="Changes and contact">
        <p>
          We may change the site or these terms, or stop running the site. When
          the terms change we’ll update the date at the top, and using the site
          after that means you accept them. If a court finds part of these terms
          unenforceable, the rest still applies. Questions go to{" "}
          <PrivacyEmail />.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
