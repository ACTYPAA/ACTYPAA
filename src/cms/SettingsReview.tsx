import { conventionDate } from "../lib/settings.js";
export default function SettingsReview({
  settings,
  context,
  review,
  acknowledged,
  setAcknowledged,
}: any) {
  return (
    <>
      <p>Convention date display: {conventionDate(settings.convention)}</p>{" "}
      {review.changed && (
        <section aria-label="Programme date review">
          <h3>Programme dates</h3>
          {context?.error && <p role="alert">{context?.error}</p>}
          {review.issues.length > 0 && (
            <>
              <p role="alert">
                {review.advisory
                  ? "These demonstration sessions are illustrative and are not confirmed convention details."
                  : "These scheduled sessions conflict with the convention dates or times. Keep the existing schedule or ask a maintainer to reschedule or withdraw them before publishing."}
              </p>
              <ul>
                {review.issues.map(
                  (
                    item: import("../../modules/cms/react/context").Issue & {
                      dateLabel: string;
                    },
                  ) => (
                    <li key={item.id}>
                      {item.title} — {item.dateLabel}: {item.reason}
                    </li>
                  ),
                )}
              </ul>
              {review.advisory && (
                <label className="cms-settings-choice">
                  <input
                    type="checkbox"
                    checked={acknowledged}
                    onChange={(event) => setAcknowledged(event.target.checked)}
                  />
                  I understand these sessions are demonstration data, labelled
                  as illustrative on the public programme.
                </label>
              )}
            </>
          )}
          {!settings.convention.startDate && (
            <p>
              Dates are unconfirmed. Official sessions remain hidden until dates
              are confirmed; demonstration sessions stay clearly labelled.
            </p>
          )}
        </section>
      )}
    </>
  );
}
