import { MIN_AGE, PRIVACY_CONTACT, PRIVACY_UPDATED } from '@/lib/privacy';

export const metadata = { title: 'Privacy · One World, One Dream' };

// Plain words on purpose. Every sentence describes what the code does today: when the code changes what we keep,
// who sees it, or which company gets it, change this page in the same pull request.
export default function PrivacyPage() {
  return (
    <main className="site wide">
      <a className="brand" href="/">One World, <b>One Dream</b></a>
      <h1>Your privacy</h1>
      <p className="lead">The short version: your dreams are private until you make them public, your email is never shown, there are no ads and no trackers, and you can delete everything yourself.</p>

      <div className="card prose">
        <h2>What we keep</h2>
        <ul className="plain">
          <li><b>Your account:</b> your email address, a hash of your password (never the password itself), and the anonymous dream name we give you.</li>
          <li><b>Your dreams:</b> the words, the symbols and feelings, the sleep signs you tick (for example, waking up unable to move), and the city. The city comes from what you write or pick. We never ask your device where you are.</li>
          <li><b>About you, only if you fill it in:</b> birth year, gender and work. Your dreams show an age range, never your birth year.</li>
          <li><b>What you do here:</b> likes, comments, messages, connections, and which dreams you open. We use this to find people who had the same dream.</li>
          <li><b>Film choices:</b> such as the style and how the people in the film look. Other people cannot see how you asked the people to look.</li>
          <li><b>Your talk with the film director:</b> the questions our AI director asks about a dream, what you answer, and the notes and the storyboard it makes for the film. Other people cannot read any of it, but the film may show what you told us. It is deleted with the dream.</li>
          <li><b>The exact place of a dream, only if you point it out:</b> Google&apos;s number for that Street View picture, the direction you looked in, what you call the place, and how it looked in your dream. We never keep the picture, the address or the coordinates. It is deleted with the dream.</li>
          <li><b>Your photo of that place, only if you add one:</b> your browser makes it smaller and takes out what a phone hides in it, such as where and when it was taken, before we get it. Please choose a photo that you took, without people in it. It is deleted with the dream, or when you remove it.</li>
          <li><b>Payments, if you buy dreams:</b> the pack, the price and Stripe&apos;s payment number. We never see your card number.</li>
        </ul>

        <h2>Who can see it</h2>
        <ul className="plain">
          <li><b>A private dream:</b> only you.</li>
          <li><b>A public dream:</b> everyone. They see its words, its city, your dream name, the sleep signs, its film if it has one, and your age range, gender and work if you filled them in.</li>
          <li><b>The exact place of a dream:</b> only you. If you tick &quot;let everyone stand here too&quot; and the dream is public, everyone can stand there and read what you call it, but never how it looked in your dream. Don&apos;t share a home.</li>
          <li><b>Your photo of a place:</b> only you, also when the dream is public. A film can show a drawn place that looks like it, and everyone who can see the dream can see its film.</li>
          <li><b>A comment:</b> everyone who can see that dream.</li>
          <li><b>A message:</b> you and the person you wrote to.</li>
          <li><b>We, who run the site,</b> can open the database when we need to fix a problem or stop abuse.</li>
        </ul>

        <h2>Companies that help us</h2>
        <ul className="plain">
          <li><b>Supabase</b> keeps the database, sign-in, the films and your photos of places, in Tokyo, Japan.</li>
          <li><b>Cloudflare</b> delivers the site and keeps short technical logs to protect it. Our older address runs on <b>Vercel</b>.</li>
          <li><b>Stripe</b> takes payments and gets your email when you buy.</li>
          <li><b>Google</b> or <b>Apple</b> tells us your email if you use their sign-in button.</li>
        </ul>
        <p><b>Only when you open the map or Street View</b>, your browser loads them from <b>Google Maps</b>. Google then sees your internet address, what you search and where you look. We don&apos;t tell Google who you are or what you dreamt. This site includes Google Maps features and content; when you use them, the <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener">Google Maps/Google Earth Additional Terms of Service</a> and the <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Google Privacy Policy</a> apply.</p>
        <p><b>Only when you tap the button for the director&apos;s first question</b>, that dream&apos;s words and then your answers can go to Qwen, an AI by <b>Alibaba Cloud</b> (Beijing, China), which writes the next question.</p>
        <p><b>Only when you ask for a film</b>, we send that dream&apos;s words, its city, your film choices, your answers, the director&apos;s notes, and what you call the exact place and how it looked in your dream to <b>Alibaba Cloud</b> (Beijing, China), which writes the storyboard and makes the video, and the dream&apos;s words, the picture descriptions and the finished film to <b>Google</b> (Gemini), which draws the pictures and checks the result. The descriptions can use what you answered and what you told us about the place. If you added a photo of the place, Google gets it too, to describe the place and to draw it; Alibaba Cloud gets that description, not the photo. The Street View picture is never sent to them. We don&apos;t send your email or your dream name. If you never ask for a question or a film, neither company gets your dream.</p>
        <p>We don&apos;t sell your data, and we don&apos;t show ads.</p>

        <h2>In your browser</h2>
        <p>One cookie keeps you signed in. Your browser also keeps your language, your choices and a dream you have not posted yet. We set no advertising or tracking cookies. Google may set its own while you use its map.</p>

        <h2>How long, and how to delete</h2>
        <ul className="plain">
          <li>We keep your things until you delete them.</li>
          <li>You can delete one dream on its own page. Its film can no longer be opened from that moment, and we remove the film files the next time our film computer cleans up. Your photo of its place is deleted at once.</li>
          <li>You can <a href="/account/delete">delete your account</a>, with all your dreams, films, comments and messages, at any time.</li>
          <li>The companies above may keep their own logs, backups and payment records for a while after that, under their own rules.</li>
        </ul>

        <h2>Age</h2>
        <p>One World, One Dream is for people aged {MIN_AGE} and over. If you think a younger child has an account here, please tell us and we will delete it.</p>

        <h2>Questions</h2>
        <p>{PRIVACY_CONTACT ? <>To see, correct or delete your data, or to ask anything about this page, write to <a href={'mailto:' + PRIVACY_CONTACT}>{PRIVACY_CONTACT}</a>.</> : <>[Contact address: the owner adds it before this page goes live.]</>}</p>
        <p className="note">Last changed: {PRIVACY_UPDATED}. If we change what we collect or who gets it, we change this page first.</p>
      </div>
      <p className="note"><a href="/">Back to the globe</a></p>
    </main>
  );
}
