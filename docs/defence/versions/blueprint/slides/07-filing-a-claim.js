Deck.slide({
  id: "filing",
  class: "s-file",
  title: "Filing a claim: the upload path",
  part: "The claim pipeline",
  time: 75,
  notes: `Now the life of a claim, starting with its files. For each file, the claim window asks the API for an upload; the API inserts an evidence row in the state pending upload and returns a presigned PUT URL, valid fifteen minutes. The browser sends the bytes straight to the object storage: files never pass through the API.

The completion step is where the server stops trusting the client. It copies the object to a key that no upload URL can write, checks the size and the first bytes against the declared type, and computes the SHA-256 itself. A file that another user already sent is flagged for the moderator. The outbox row is written in the same transaction.

The worker then reads the file: the metadata, kept for staff only; a sixty-four-bit perceptual hash that finds the same photo resized in another claim; the faces, with the YuNet detector of OpenCV; the text read by RapidOCR, whose lines with a number, an e-mail, a handle or an address become suggested masks; and the picture signs. A PDF is first rendered to images, five pages at most, so a receipt sent as a PDF is read like a screenshot, but a claim still needs a photo.

Then the claim itself: at least one photo, the evidence groups of its type, the target identifier and its cluster, and the claim, its opening entry, its evidence links and its outbox row are written in one commit.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">07</span>The claim pipeline · 1 of 3</p>
    <h2>Files go straight to storage. The server trusts nothing it did not compute.</h2>
    <figure class="bp">
      <svg viewBox="0 0 1696 446" width="1696" height="446" role="img" aria-label="Sequence of a presigned upload: the claim window asks the API for an upload, receives a presigned PUT URL valid fifteen minutes, sends the bytes to the object storage, then completes the upload; the API copies the object to a frozen key, checks size, magic bytes and SHA-256, writes the evidence row and an outbox row; the worker takes the row and reads the file.">
        <defs><marker id="fc-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker><marker id="fc-ahr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="ahr" d="M0 0L10 5L0 10z"/></marker></defs>
        <g data-build="1">
          <rect class="box" x="50" y="6" width="220" height="56"/><text class="t" x="160" y="42" text-anchor="middle">Claim window</text>
          <rect class="box" x="450" y="6" width="220" height="56"/><text class="t" x="560" y="42" text-anchor="middle">Claims API</text>
          <rect class="box" x="850" y="6" width="220" height="56"/><text class="t" x="960" y="42" text-anchor="middle">Storage · S3</text>
          <rect class="box" x="1180" y="6" width="220" height="56"/><text class="t" x="1290" y="42" text-anchor="middle">PostgreSQL</text>
          <rect class="box" x="1470" y="6" width="220" height="56"/><text class="t" x="1580" y="42" text-anchor="middle">Worker</text>
          <path class="ghost" d="M160 62 V440 M560 62 V440 M960 62 V440 M1290 62 V440 M1580 62 V440"/>
        </g>
        <g data-build="2">
          <path class="wire draw" pathLength="1" d="M160 104 H556" marker-end="url(#fc-ah)"/><text x="172" y="94">1 · POST /evidence/uploads</text>
          <path class="wire draw" pathLength="1" d="M560 140 H1286" marker-end="url(#fc-ah)"/><text x="572" y="130">2 · INSERT evidence (pending_upload)</text>
          <path class="wire dash draw" pathLength="1" d="M560 176 H164" marker-end="url(#fc-ah)"/><text x="172" y="166">3 · presigned PUT URL · 15 min</text>
          <path class="wire live draw" pathLength="1" d="M160 212 H956" marker-end="url(#fc-ahr)"/><text class="fg" x="172" y="202">4 · PUT the bytes: straight to storage, never through the API</text>
        </g>
        <g data-build="3">
          <path class="wire draw" pathLength="1" d="M160 248 H556" marker-end="url(#fc-ah)"/><text x="172" y="238">5 · POST /evidence/{id}/complete</text>
          <path class="wire draw" pathLength="1" d="M560 284 H956" marker-end="url(#fc-ah)"/><text x="572" y="274">6 · copy to a frozen key</text>
          <path class="wire draw" pathLength="1" d="M560 306 H490 V336 H556" marker-end="url(#fc-ah)"/><text x="480" y="310" text-anchor="end">7 · size · magic bytes</text><text x="480" y="344" text-anchor="end">SHA-256 computed here</text>
          <path class="wire draw" pathLength="1" d="M560 372 H1286" marker-end="url(#fc-ah)"/><text x="572" y="362">8 · uploaded · duplicate_of_id? · outbox row</text>
        </g>
        <g data-build="4">
          <path class="wire draw" pathLength="1" d="M1580 408 H1294" marker-end="url(#fc-ah)"/><text x="1302" y="398">9 · takes the row</text>
          <path class="wire draw" pathLength="1" d="M1580 438 H964" marker-end="url(#fc-ah)"/><text x="972" y="428">10 · reads the file</text>
        </g>
      </svg>
    </figure>
    <div class="cols-3 stretch fill">
      <article class="card" data-build="5"><p class="spec"><b>11</b> · The worker reads</p><p class="small soft">EXIF metadata, staff only. A 64-bit pHash finds the same photo resized elsewhere. Faces with YuNet. OCR lines holding a number, an e-mail, a handle or an address become suggested masks. A PDF is rendered first.</p></article>
      <article class="card" data-build="6"><p class="spec"><b>12</b> · POST /claims</p><p class="small soft">One photo at least and the evidence groups of the type. The target identifier and its cluster. Not oneself, no double, a daily limit. The claim, its opening entry, its evidence links and its outbox row commit together, then <span class="mono">201</span>.</p></article>
      <article class="card accent" data-build="7"><p class="spec"><b>The trust boundary</b></p><p class="small soft">The completion step is where the server stops trusting the client: a key no upload URL can write, the first bytes checked against the declared type, a SHA-256 it computed itself. A file another user already sent is flagged for the moderator.</p></article>
    </div>
  `,
});
