// Optional build integration test. Restores the settings document and normal build in finally.
import { readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = fileURLToPath(new URL("..", import.meta.url)),
  path = new URL("../src/data/site.json", import.meta.url),
  original = await readFile(path),
  programmePath = new URL("../src/data/programme.json", import.meta.url),
  originalProgramme = await readFile(programmePath);
const build = () =>
  execFileSync("npm", ["run", "build"], { cwd: root, stdio: "pipe" });
const html = (page) =>
  readFile(new URL("../dist/" + page, import.meta.url), "utf8");
try {
  const value = JSON.parse(original);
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
  await writeFile(path, JSON.stringify(value));
  build();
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
  const officialProgramme = JSON.parse(originalProgramme);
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
    "Out-of-range official sessions must fail the public build",
  );
  await writeFile(programmePath, originalProgramme);
  value.convention.startDate = "";
  value.general.title = "<script>alert(1)</script>";
  await writeFile(path, JSON.stringify(value));
  assert.throws(
    build,
    "Malformed settings must fail a new build instead of generating unsafe pages",
  );
  console.log(
    "PASS: configured and optional settings render through Astro, shared information stays consistent, protected statements remain fixed, and invalid settings block a new build.",
  );
} finally {
  await writeFile(path, original);
  await writeFile(programmePath, originalProgramme);
  build();
  console.log(
    "Settings document restored and normal production build rebuilt.",
  );
}
