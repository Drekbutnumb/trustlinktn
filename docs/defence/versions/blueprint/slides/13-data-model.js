Deck.slide({
  id: "model",
  class: "s-model",
  title: "The data model",
  part: "Guarantees",
  time: 75,
  notes: `The data model has one hundred forty tables, thirty-six of them lookup tables, created by sixty-three migration files, each with a working downgrade. The global class diagram of the report keeps the seventeen core entities; here is its heart, drawn from the report.

The identity core: a User has one phone Identifier, the same node that other users may report. An Identifier never holds a value in clear: a keyed hash, a ciphertext and the version of the key. Identifiers are joined by edges into a Cluster, and a Cluster carries up to three trust scores, one per side.

A store page is a Profile, bound to its permanent platform id, not its handle, with an OwnershipPeriod that says who proved it and until when.

The claims: a Claim points at its target Identifier and holds its entries; each entry carries evidence, with the SHA-256, the perceptual hash and the key of the masked copy.

Types and thresholds are lookup tables and settings rows, never enums, so the user can revise any of them without a migration.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">13</span>Data model</p>
    <h2>140 tables, 36 lookup tables, 63 migrations. The core in ten classes.</h2>
    <figure class="bp fill">
      <svg viewBox="0 0 1696 660" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Core class diagram: User, Identifier, Cluster, TrustScore, Profile, StoreDetails, OwnershipPeriod, Claim, ClaimEntry and Evidence with their attributes and associations, from the report's global class diagram.">
        <defs><marker id="dm-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker></defs>
        <g data-build="1">
          <rect class="box" x="0" y="0" width="320" height="135"/><path class="wire thin" d="M0 40 H320"/><text class="t" x="16" y="29">OwnershipPeriod</text><text class="s" x="16" y="64">verification_kind</text><text class="s" x="16" y="91">started_at · valid_until</text><text class="s" x="16" y="118">ended_at</text>
          <rect class="box" x="700" y="0" width="340" height="135"/><path class="wire thin" d="M700 40 H1040"/><text class="t" x="716" y="29">Profile</text><text class="s" x="716" y="64">platform_code</text><text class="s" x="716" y="91">platform_internal_id</text><text class="s" x="716" y="118">current_handle · url</text>
          <rect class="box" x="1100" y="0" width="280" height="135"/><path class="wire thin" d="M1100 40 H1380"/><text class="t" x="1116" y="29">StoreDetails</text><text class="s" x="1116" y="64">name · slug</text><text class="s" x="1116" y="91">store_type_code</text><text class="s" x="1116" y="118">hashtags · status</text>
          <rect class="box" x="0" y="190" width="320" height="189"/><path class="wire thin" d="M0 230 H320"/><text class="t" x="16" y="219">User</text><text class="s" x="16" y="254">nickname</text><text class="s" x="16" y="281">email_encrypted</text><text class="s" x="16" y="308">password_hash</text><text class="s" x="16" y="335">role_code · account_type</text><text class="s" x="16" y="362">phone_since</text>
          <rect class="box red" x="700" y="190" width="340" height="162"/><path class="wire thin" d="M700 230 H1040"/><text class="t" x="716" y="219">Identifier</text><text class="s" x="716" y="254">type_code · value_hmac</text><text class="s" x="716" y="281">value_encrypted</text><text class="s" x="716" y="308">hmac_key_version</text><text class="s" x="716" y="335">display_hint</text>
          <path class="wire" d="M160 135 V190" marker-end="url(#dm-ah)"/>
          <text class="s" x="176" y="168">owner · 1</text>
          <path class="wire" d="M320 70 H700" marker-end="url(#dm-ah)"/>
          <text class="s" x="340" y="60">* — 1</text>
          <path class="wire" d="M1040 70 H1100" marker-end="url(#dm-ah)"/>
          <text class="s" x="1070" y="60" text-anchor="middle">0..1</text>
          <path class="wire" d="M870 135 V190" marker-end="url(#dm-ah)"/>
          <text class="s" x="886" y="168">store page · 0..1</text>
          <path class="wire" d="M320 250 H700" marker-end="url(#dm-ah)"/>
          <text class="s" x="340" y="240">phone · 0..1</text>
        </g>
        <g data-build="2">
          <rect class="box" x="0" y="440" width="320" height="189"/><path class="wire thin" d="M0 480 H320"/><text class="t" x="16" y="469">Claim</text><text class="s" x="16" y="504">case_number · direction</text><text class="s" x="16" y="531">status · visibility</text><text class="s" x="16" y="558">outcome_code</text><text class="s" x="16" y="585">filed_ip_hash</text><text class="s" x="16" y="612">order_id</text>
          <rect class="box" x="430" y="470" width="240" height="108"/><path class="wire thin" d="M430 510 H670"/><text class="t" x="446" y="499">ClaimEntry</text><text class="s" x="446" y="534">role · entry_type</text><text class="s" x="446" y="561">round · text</text>
          <rect class="box" x="700" y="440" width="340" height="162"/><path class="wire thin" d="M700 480 H1040"/><text class="t" x="716" y="469">Evidence</text><text class="s" x="716" y="504">kind_code · sha256</text><text class="s" x="716" y="531">phash · strength_level</text><text class="s" x="716" y="558">redacted_key</text><text class="s" x="716" y="585">reporter_masks</text>
          <path class="wire" d="M160 379 V440" marker-end="url(#dm-ah)"/>
          <text class="s" x="176" y="416">claimant · 1 — *</text>
          <path class="wire" d="M320 460 H400 V400 H870 V356" marker-end="url(#dm-ah)"/>
          <text class="s" x="420" y="390">target · 1</text>
          <path class="wire" d="M320 520 H430" marker-end="url(#dm-ah)"/>
          <text class="s" x="330" y="548">1 — 1..*</text>
          <path class="wire" d="M670 524 H700" marker-end="url(#dm-ah)"/>
          <path class="dimline" d="M685 530 V614"/>
          <text class="s" x="685" y="634" text-anchor="middle">0..1 — 1..*</text>
        </g>
        <g data-build="3">
          <rect class="box" x="1240" y="190" width="300" height="81"/><path class="wire thin" d="M1240 230 H1540"/><text class="t" x="1256" y="219">Cluster</text><text class="s" x="1256" y="254">status · merged_into_id</text>
          <rect class="box" x="1400" y="0" width="296" height="135"/><path class="wire thin" d="M1400 40 H1696"/><text class="t" x="1416" y="29">TrustScore</text><text class="s" x="1416" y="64">side · score · tier</text><text class="s" x="1416" y="91">score_version</text><text class="s" x="1416" y="118">never in any API</text>
          <path class="wire" d="M1040 230 H1240" marker-end="url(#dm-ah)"/>
          <text class="s" x="1052" y="220">linked in · 1</text>
          <path class="wire" d="M1040 300 H1090 V330 H1044" marker-end="url(#dm-ah)"/>
          <text class="s" x="1100" y="322">edge *</text>
          <path class="wire" d="M1480 190 V139" marker-end="url(#dm-ah)"/>
          <text class="s" x="1496" y="168">0..3</text>
          <text class="lab" x="1240" y="340">one score per side of a cluster</text>
          <text class="lab" x="1240" y="400">lookup tables and settings,</text><text class="lab" x="1240" y="426">never enums</text>
          <text class="lab" x="1240" y="486">every migration downgrades;</text><text class="lab" x="1240" y="512">head 0065 joins five branches</text>
        </g>
      </svg>
    </figure>
  `,
});
