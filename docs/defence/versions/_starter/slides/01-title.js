Deck.slide({
  id: "title",
  class: "s-title",
  title: "Title",
  part: "Opening",
  time: 40,
  notes: `Good morning. My name is [Name]. I present TrustLinkTN, my final-year project at [School], carried out with [Company].

TrustLinkTN lets a buyer check a store before paying and a store check a buyer before shipping, with evidence instead of rumours.`,
  html: String.raw`
    <p class="eyebrow" data-build="1"><span class="idx">01</span>Final-year project defence</p>
    <h1 class="brand" data-build="1">TrustLink<b>TN</b></h1>
    <p class="tagline" data-build="2">Check before paying.<br><span>Check before shipping.</span></p>
    <dl class="meta">
      <div data-build="3"><dt>Presented by</dt><dd><span class="ph">[Name]</span></dd><dd class="sub">Business Information Systems</dd></div>
      <div data-build="3"><dt>School</dt><dd><span class="ph">[School]</span></dd><dd class="sub">Final-year project</dd></div>
      <div data-build="3"><dt>Supervisors</dt><dd><span class="ph">[Name]</span> and <span class="ph">[Name]</span></dd><dd class="sub">Host company <span class="ph">[Company]</span></dd></div>
      <div data-build="3"><dt>Academic year</dt><dd><span class="ph">[2026/2027]</span></dd></div>
    </dl>
  `,
});
