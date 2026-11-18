// Fixture builds never rewrite production documents, output or caches.
import { createBuildWorkspace } from "./helpers/build-workspace.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const workspace = await createBuildWorkspace();
const settingsFixture = await readFile(
  new URL("fixtures/site.json", import.meta.url),
);
const programmeFixture = await readFile(
  new URL("fixtures/programme.json", import.meta.url),
);
const path = "src/data/site.json",
  programmePath = "src/data/programme.json";
const build = () => workspace.build();
const html = (page) => workspace.read("dist/" + page);
const writeFile = workspace.write;
try {
  const value = JSON.parse(settingsFixture);
  value.general.title = "ACTYPAA settings build verification";
  value.general.organisationName = "ACTYPAA service committee";
  value.general.location = "Canberra city";
  value.homepage.heroHeading = "Service & fellowship\nTogether in A.A.";
  value.homepage.newsletterText = "Join our committee updates.";
  value.convention.name = "ACTYPAA Fellowship Convention";
  value.convention.startDate = "2027-11-19";
  value.convention.startTime = "19:00";
  value.convention.endDate = "2027-11-21";
  value.convention.endTime = "12:00";
  value.convention.venueName = "Community Hall";
  value.convention.venueAddress = "1 Fellowship Street\nCanberra ACT";
  value.convention.registrationUrl = "https://example.com/registration";
  value.contact.email = "committee@example.com";
  value.contact.phone = "+61 2 1234 5678";
  value.contact.message = "Contact our service committee.";
  value.social.facebook = "https://facebook.com/actypaa";
  value.footer.note = "Thank you for supporting service.";
  await writeFile(path, JSON.stringify(value, null, 2));
  build();
  const home = await html("index.html"),
    convention = await html("convention/index.html"),
    contact = await html("contact/index.html"),
    events = await html("events/index.html");
  assert.ok(
    home.includes("<title>ACTYPAA settings build verification</title>"),
  );
  assert.ok(home.includes("Service &amp; fellowship"));
  const programme = await html("programme/index.html");
  assert.ok(programme.includes("ACTYPAA Fellowship Convention"));
  assert.ok(programme.includes("19 November 2027 at 19:00"));
  assert.ok(programme.includes("Demonstration programme"));
  for (const page of [home, convention]) {
    assert.ok(page.includes("Community Hall"));
    assert.ok(page.includes("19 November 2027 at 19:00"));
    assert.ok(page.includes("https://example.com/registration"));
  }
  for (const page of [home, contact, events]) {
    assert.ok(page.includes("ACTYPAA service committee"));
    assert.ok(page.includes("mailto:committee@example.com"));
    assert.ok(page.includes("Thank you for supporting service."));
    assert.ok(page.includes("https://facebook.com/actypaa"));
    assert.ok(page.includes("Tradition 6"));
    assert.ok(page.includes("does not endorse"));
  }
  assert.ok(
    (await html("subscribe/index.html")).includes(
      "Join our committee updates.",
    ),
  );
  assert.ok(home.includes("Tradition 3"));
  assert.ok(!home.includes("/api/admin/settings"));
  for (const collection of ["events", "fundraising"]) {
    const listing = await html(collection + "/index.html");
    assert.ok(listing.includes(`/${collection}/fixture-published/`));
    assert.ok(!listing.includes(`/${collection}/fixture-draft/`));
    await html(`${collection}/fixture-published/index.html`);
    await assert.rejects(
      () => html(`${collection}/fixture-draft/index.html`),
      (error) => error.code === "ENOENT",
    );
    await workspace.remove(`src/content/${collection}`);
  }
  build(); // Rebuild with cached entries, then from a fresh store: neither may retain deleted posts.
  for (const collection of ["events", "fundraising"]) {
    assert.ok(
      !(await html(collection + "/index.html")).includes("fixture-published"),
    );
    await assert.rejects(
      () => html(`${collection}/fixture-published/index.html`),
      (error) => error.code === "ENOENT",
    );
  }
  await workspace.remove(".test-cache");
  build();
  assert.ok(
    (await html("events/index.html")).includes(
      "Nothing on the calendar just yet.",
    ),
  );
  assert.ok(
    (await html("fundraising/index.html")).includes(
      "Something's in the works.",
    ),
  );
  value.convention.startDate = "";
  value.convention.startTime = "";
  value.convention.endDate = "";
  value.convention.endTime = "";
  value.convention.dateNote = "";
  value.convention.venueName = "";
  value.convention.venueAddress = "";
  value.convention.registrationUrl = "";
  delete value.contact;
  delete value.social;
  delete value.footer;
  // Creating the first entry again after deletion must work without placeholders.
  for (const collection of ["events", "fundraising"]) {
    await writeFile(
      `src/content/${collection}/fixture-recreated.md`,
      await readFile(
        new URL(`fixtures/content/${collection}.md`, import.meta.url),
      ),
    );
  }
  await writeFile(path, JSON.stringify(value));
  build();
  for (const collection of ["events", "fundraising"])
    await html(`${collection}/fixture-recreated/index.html`);
  const unconfirmed = await html("convention/index.html"),
    blankContact = await html("contact/index.html");
  assert.ok(unconfirmed.includes("Dates to be confirmed"));
  assert.ok(
    (await html("programme/index.html")).includes("Dates to be confirmed"),
  );
  assert.ok(unconfirmed.includes("Venue to be confirmed"));
  assert.ok(unconfirmed.includes("Get registration updates"));
  assert.ok(!blankContact.includes("mailto:"));
  assert.ok(!blankContact.includes("facebook.com/actypaa"));
  assert.ok(
    blankContact.includes("Contact details will be shared when confirmed."),
  );
  const officialProgramme = JSON.parse(programmeFixture);
  officialProgramme.demonstration = false;
  await writeFile(programmePath, JSON.stringify(officialProgramme));
  build();
  const hiddenProgramme = await html("programme/index.html");
  assert.ok(
    hiddenProgramme.includes(
      "programme will be published once convention dates are confirmed",
    ),
  );
  assert.ok(!hiddenProgramme.includes("<h2>Opening"));
  value.convention.startDate = "2028-01-01";
  await writeFile(path, JSON.stringify(value));
  assert.throws(
    build,
    (error) =>
      /Programme sessions conflict with the convention schedule/.test(
        error.message,
      ),
    "Out-of-range official sessions must fail the public build",
  );
  await writeFile(programmePath, programmeFixture);
  value.convention.startDate = "";
  value.general.title = "<script>alert(1)</script>";
  await writeFile(path, JSON.stringify(value));
  assert.throws(
    build,
    (error) =>
      /Use plain text without HTML or control characters/.test(error.message),
    "Malformed settings must fail a new build instead of generating unsafe pages",
  );
  console.log(
    "PASS: configured and optional settings render through Astro, shared information stays consistent, protected statements remain fixed, and invalid settings block a new build.",
  );
} finally {
  await workspace.dispose();
  console.log(
    "Disposable settings/programme build checkout removed; production source and output were never modified.",
  );
}
