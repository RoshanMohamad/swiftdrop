import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ApiError,
  createParcel,
  createQuote,
  errorMessage,
  getParcel,
  getParcelReceipt,
  getTracking,
  listParcels,
} from "../auth/client.js";
import {
  bookingRequestSchema,
  handlingNoteSchema,
  quoteRequestSchema,
  type HandlingNote,
  type QuoteRequest,
} from "@swiftdrop/contracts";
import {
  usePrivateParcelRealtime,
  usePublicParcelRealtime,
} from "../../shared/realtime/index.js";
import { Icon } from "../../shared/components/Icon.js";
import { LocationPicker } from "../../shared/components/LocationPicker.js";
const money = (cents: number) =>
  new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR" }).format(
    cents / 100,
  );
const statusLabel = (status: string) =>
  status
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
const statusClass = (status: string) =>
  `status-badge status-${status.toLowerCase().replaceAll("_", "-")}`;
/** Happy-path order shown as the progress stepper on public tracking. */
const TRACKING_STEPS: string[] = [
  "CREATED",
  "PICKED_UP",
  "IN_TRANSIT",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const handlingNoteLabel: Record<HandlingNote, string> = {
  FRAGILE: "Fragile",
  KEEP_DRY: "Keep dry",
  THIS_WAY_UP: "This way up",
  HANDLE_WITH_CARE: "Handle with care",
};
type BookingExtras = {
  pickupAddress: string;
  pickupContactName: string;
  pickupContactPhone: string;
  preferredPickupDate: string;
  itemDescription: string;
  handlingNote: string;
  declaredValue: string;
};
const emptyExtras: BookingExtras = {
  pickupAddress: "",
  pickupContactName: "",
  pickupContactPhone: "",
  preferredPickupDate: "",
  itemDescription: "",
  handlingNote: "",
  declaredValue: "",
};
const parcelValidationMessages: Record<string, string> = {
  originDistrict: "Enter the pickup district (1–80 characters).",
  destinationDistrict: "Enter the delivery district (1–80 characters).",
  weightGrams: "Weight must be a whole number from 1 to 30,000 grams.",
  lengthMm: "Length must be a whole number from 1 to 1,500 mm.",
  widthMm: "Width must be a whole number from 1 to 1,500 mm.",
  heightMm: "Height must be a whole number from 1 to 1,500 mm.",
  recipientName: "Enter a recipient name using 2–120 characters.",
  recipientPhone: "Enter a valid Sri Lankan mobile number, e.g. 0771234567.",
  recipientAddress: "Enter a delivery address using 5–300 characters.",
  pickupAddress: "Pickup address must be 5–300 characters.",
  pickupContactName: "Pickup contact name must be 2–120 characters.",
  pickupContactPhone: "Enter a valid Sri Lankan mobile number.",
  preferredPickupDate: "Enter a valid calendar date.",
  itemDescription: "Item description must be 1–200 characters.",
  declaredValue: "Enter a valid declared value, such as 2500 or 2500.50.",
  declaredValueCents: "Declared value must be between LKR 0 and LKR 1,000,000.",
};
function validationErrors(
  issues: readonly {
    path: readonly PropertyKey[];
    message: string;
  }[],
  extras?: BookingExtras,
) {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const field = String(issue.path[0] ?? "form");
    if (
      issue.message ===
      "Give the pickup address, contact name and contact phone together."
    ) {
      const missingPickupField = (
        ["pickupAddress", "pickupContactName", "pickupContactPhone"] as const
      ).find((pickupField) => !extras?.[pickupField].trim());
      errors[missingPickupField ?? "pickupAddress"] =
        "Complete all pickup details or leave all three blank.";
      continue;
    }
    const inputField = field === "declaredValueCents" ? "declaredValue" : field;
    errors[inputField] ??=
      parcelValidationMessages[field] ??
      parcelValidationMessages[inputField] ??
      issue.message;
  }
  return errors;
}
/** Drops blank optional fields so the API never receives empty strings; LKR text becomes integer cents. */
function bookingExtras(extras: BookingExtras) {
  const out: Record<string, string | number> = {};
  for (const key of [
    "pickupAddress",
    "pickupContactName",
    "pickupContactPhone",
    "preferredPickupDate",
    "itemDescription",
    "handlingNote",
  ] as const) {
    const value = extras[key].trim();
    if (value) out[key] = value;
  }
  const declared = extras.declaredValue.trim();
  if (declared) {
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(declared))
      throw new Error(
        "Enter the declared value in rupees, such as 2500 or 2500.50.",
      );
    out["declaredValueCents"] = Math.round(Number(declared) * 100);
  }
  return out;
}

export function NewParcelLegacy() {
  const navigate = useNavigate();
  const [quote, setQuote] = useState<Awaited<
    ReturnType<typeof createQuote>
  > | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [request, setRequest] = useState<QuoteRequest>({
    originDistrict: "Colombo",
    destinationDistrict: "Kandy",
    weightGrams: 2000,
    lengthMm: 250,
    widthMm: 180,
    heightMm: 120,
  });
  const [recipient, setRecipient] = useState({
    recipientName: "",
    recipientPhone: "",
    recipientAddress: "",
  });
  const [key, setKey] = useState("");
  const [attempted, setAttempted] = useState<ReturnType<
    typeof bookingRequestSchema.parse
  > | null>(null);
  async function getQuote(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      setQuote(await createQuote(quoteRequestSchema.parse(request)));
      setKey(crypto.randomUUID());
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }
  async function confirm(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const input =
        attempted ??
        bookingRequestSchema.parse({ quoteId: quote!.id, ...recipient });
      setAttempted(input);
      const parcel = await createParcel(input, key);
      navigate(`/parcels/${parcel.id}`, { replace: true });
    } catch (reason) {
      if (reason instanceof ApiError && reason.problem.status === 410) {
        setQuote(null);
        setAttempted(null);
      }
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }
  if (quote)
    return (
      <section className="auth-panel">
        <span className="eyebrow">Review your delivery</span>
        <h1>Ready to send?</h1>
        <div className="notice">
          <p>
            {quote.originTown} → {quote.destinationTown}
          </p>
          <p>
            {request.weightGrams / 1000} kg · {request.lengthMm} ×{" "}
            {request.widthMm} × {request.heightMm} mm
          </p>
          <strong>{money(quote.feeCents)}</strong>
          <p>Quote expires {new Date(quote.expiresAt).toLocaleTimeString()}.</p>
        </div>
        <form onSubmit={(event) => void confirm(event)}>
          <label htmlFor="recipientName">Recipient name</label>
          <input
            id="recipientName"
            required
            minLength={2}
            maxLength={120}
            disabled={!!attempted}
            value={recipient.recipientName}
            onChange={(event) =>
              setRecipient({ ...recipient, recipientName: event.target.value })
            }
          />
          <label htmlFor="recipientPhone">Recipient phone</label>
          <input
            id="recipientPhone"
            required
            autoComplete="tel"
            disabled={!!attempted}
            value={recipient.recipientPhone}
            onChange={(event) =>
              setRecipient({ ...recipient, recipientPhone: event.target.value })
            }
          />
          <small>Use a Sri Lankan mobile number.</small>
          <label htmlFor="recipientAddress">Delivery address</label>
          <input
            id="recipientAddress"
            required
            minLength={5}
            maxLength={300}
            autoComplete="street-address"
            disabled={!!attempted}
            value={recipient.recipientAddress}
            onChange={(event) =>
              setRecipient({
                ...recipient,
                recipientAddress: event.target.value,
              })
            }
          />
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <button className="primary" disabled={pending}>
            {pending
              ? "Booking…"
              : attempted
                ? "Retry booking"
                : "Confirm booking"}
          </button>
        </form>
        <button
          className="secondary"
          disabled={pending}
          onClick={() => {
            setQuote(null);
            setKey("");
            setAttempted(null);
          }}
        >
          Change parcel details
        </button>
      </section>
    );
  return (
    <section className="auth-panel">
      <span className="eyebrow">Customer booking</span>
      <h1>Send a parcel.</h1>
      <form onSubmit={(event) => void getQuote(event)}>
        <label htmlFor="originDistrict">Pickup district</label>
        <input
          id="originDistrict"
          required
          value={request.originDistrict}
          onChange={(event) =>
            setRequest({ ...request, originDistrict: event.target.value })
          }
        />
        <label htmlFor="destinationDistrict">Delivery district</label>
        <input
          id="destinationDistrict"
          required
          value={request.destinationDistrict}
          onChange={(event) =>
            setRequest({ ...request, destinationDistrict: event.target.value })
          }
        />
        <label htmlFor="weight">Weight (grams)</label>
        <input
          id="weight"
          type="number"
          min="1"
          max="30000"
          required
          value={request.weightGrams}
          onChange={(event) =>
            setRequest({ ...request, weightGrams: Number(event.target.value) })
          }
        />
        <div className="parcel-dimensions">
          {(["lengthMm", "widthMm", "heightMm"] as const).map((field) => (
            <div key={field}>
              <label htmlFor={field}>{field.replace("Mm", "")} (mm)</label>
              <input
                id={field}
                type="number"
                min="1"
                max="1500"
                required
                value={request[field]}
                onChange={(event) =>
                  setRequest({
                    ...request,
                    [field]: Number(event.target.value),
                  })
                }
              />
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
        <button className="primary" disabled={pending}>
          {pending ? "Checking price…" : "Get a quote"}
        </button>
      </form>
      <p>
        <Link to="/parcels">View your bookings</Link>
      </p>
    </section>
  );
}

export function NewParcel() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [quote, setQuote] = useState<Awaited<
    ReturnType<typeof createQuote>
  > | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [request, setRequest] = useState<QuoteRequest>({
    originDistrict: "",
    destinationDistrict: "",
    weightGrams: 0,
    lengthMm: 0,
    widthMm: 0,
    heightMm: 0,
  });
  const [recipient, setRecipient] = useState({
    recipientName: "",
    recipientPhone: "",
    recipientAddress: "",
  });
  const [extras, setExtras] = useState<BookingExtras>(emptyExtras);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [key, setKey] = useState("");
  const [attempted, setAttempted] = useState<ReturnType<
    typeof bookingRequestSchema.parse
  > | null>(null);

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setError("");
  }

  function fieldAttributes(field: string, hintId?: string) {
    const describedBy = [
      hintId,
      fieldErrors[field] ? `${field}-error` : undefined,
    ]
      .filter(Boolean)
      .join(" ");
    return {
      "aria-invalid": Boolean(fieldErrors[field]),
      "aria-describedby": describedBy || undefined,
    };
  }

  function fieldError(field: string) {
    const message = fieldErrors[field];
    return message ? (
      <small id={`${field}-error`} className="field-error">
        {message}
      </small>
    ) : null;
  }

  function updateRequest(next: QuoteRequest, field: keyof QuoteRequest) {
    setRequest(next);
    setQuote(null);
    setKey("");
    setAttempted(null);
    clearFieldError(field);
  }

  function updateExtras(field: keyof BookingExtras, value: string) {
    setExtras((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
  }

  function validateRecipient() {
    let optionalFields: Record<string, string | number>;
    try {
      optionalFields = bookingExtras(extras);
    } catch (reason) {
      setFieldErrors({
        declaredValue:
          reason instanceof Error
            ? reason.message
            : parcelValidationMessages.declaredValue,
      });
      return null;
    }
    const result = bookingRequestSchema.safeParse({
      quoteId: quote?.id,
      ...recipient,
      ...optionalFields,
    });
    if (!result.success) {
      setFieldErrors(validationErrors(result.error.issues, extras));
      return null;
    }
    setFieldErrors({});
    return result.data;
  }

  async function getQuote(event: FormEvent) {
    event.preventDefault();
    setError("");
    const parsed = quoteRequestSchema.safeParse(request);
    if (!parsed.success) {
      setFieldErrors(validationErrors(parsed.error.issues));
      return;
    }
    setFieldErrors({});
    try {
      setPending(true);
      setQuote(await createQuote(parsed.data));
      setKey(crypto.randomUUID());
      setStep(2);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  function continueToReview(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (validateRecipient()) setStep(3);
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setError("");
    const input = attempted ?? validateRecipient();
    if (!input || !quote || !key) return;
    setAttempted(input);
    setPending(true);
    try {
      const parcel = await createParcel(input, key);
      navigate(`/parcels/${parcel.id}`, { replace: true });
    } catch (reason) {
      if (reason instanceof ApiError && reason.problem.status === 410) {
        setQuote(null);
        setKey("");
        setAttempted(null);
        setStep(1);
      }
      setError(errorMessage(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="auth-panel booking-wizard">
      <span className="eyebrow">Customer booking</span>
      <h1>
        <span className="title-icon">
          <Icon name="send" />
        </span>
        Send a parcel.
      </h1>
      <ol className="wizard-progress" aria-label="Booking progress">
        {["Parcel details", "Recipient", "Review"].map((label, index) => {
          const number = index + 1;
          return (
            <li
              key={label}
              className={
                number === step ? "current" : number < step ? "done" : ""
              }
              aria-current={number === step ? "step" : undefined}
            >
              <span>{number}</span>
              {label}
            </li>
          );
        })}
      </ol>
      {step === 1 && (
        <form
          className="wizard-rows"
          noValidate
          onSubmit={(event) => void getQuote(event)}
        >
          <h2>Parcel details</h2>
          <p className="muted">
            Your account is the sender. Tell us where the parcel is going and
            how large it is.
          </p>
          <label htmlFor="originDistrict">
            <Icon name="pin" />
            Pickup district
          </label>
          <input
            id="originDistrict"
            required
            maxLength={80}
            {...fieldAttributes("originDistrict")}
            value={request.originDistrict}
            onChange={(event) =>
              updateRequest(
                { ...request, originDistrict: event.target.value },
                "originDistrict",
              )
            }
          />
          {fieldError("originDistrict")}
          <label htmlFor="destinationDistrict">
            <Icon name="pin" />
            Delivery district
          </label>
          <input
            id="destinationDistrict"
            required
            maxLength={80}
            {...fieldAttributes("destinationDistrict")}
            value={request.destinationDistrict}
            onChange={(event) =>
              updateRequest({
                ...request,
                destinationDistrict: event.target.value,
              }, "destinationDistrict")
            }
          />
          {fieldError("destinationDistrict")}
          <label htmlFor="weight">
            <Icon name="box" />
            Weight (grams)
          </label>
          <input
            id="weight"
            type="number"
            min="1"
            max="30000"
            required
            {...fieldAttributes("weightGrams")}
            value={request.weightGrams || ""}
            onChange={(event) =>
              updateRequest({
                ...request,
                weightGrams: Number(event.target.value),
              }, "weightGrams")
            }
          />
          {fieldError("weightGrams")}
          <div className="parcel-dimensions">
            {(["lengthMm", "widthMm", "heightMm"] as const).map((field) => (
              <div key={field}>
                <label htmlFor={field}>{field.replace("Mm", "")} (mm)</label>
                <input
                  id={field}
                  type="number"
                  min="1"
                  max="1500"
                  required
                  {...fieldAttributes(field)}
                  value={request[field] || ""}
                  onChange={(event) =>
                    updateRequest({
                      ...request,
                      [field]: Number(event.target.value),
                    }, field)
                  }
                />
                {fieldError(field)}
              </div>
            ))}
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={pending}>
            {pending ? "Getting your quote…" : "Continue to recipient"}
            <Icon name="arrow-right" />
          </button>
        </form>
      )}
      {step === 2 && quote && (
        <form
          className="wizard-rows"
          noValidate
          onSubmit={continueToReview}
        >
          <h2>Recipient details</h2>
          <p className="muted">Who should receive this parcel?</p>
          <label htmlFor="recipientName">
            <Icon name="user" />
            Recipient name
          </label>
          <input
            id="recipientName"
            required
            minLength={2}
            maxLength={120}
            {...fieldAttributes("recipientName")}
            value={recipient.recipientName}
            onChange={(event) => {
              setRecipient({ ...recipient, recipientName: event.target.value })
              clearFieldError("recipientName");
            }}
          />
          {fieldError("recipientName")}
          <label htmlFor="recipientPhone">
            <Icon name="phone" />
            Recipient phone
          </label>
          <input
            id="recipientPhone"
            type="tel"
            required
            autoComplete="tel"
            {...fieldAttributes("recipientPhone", "recipientPhone-hint")}
            value={recipient.recipientPhone}
            onChange={(event) => {
              setRecipient({ ...recipient, recipientPhone: event.target.value })
              clearFieldError("recipientPhone");
            }}
          />
          <small id="recipientPhone-hint">
            Use a Sri Lankan mobile number.
          </small>
          {fieldError("recipientPhone")}
          <label htmlFor="recipientAddress">
            <Icon name="building" />
            Delivery address
          </label>
          <input
            id="recipientAddress"
            required
            minLength={5}
            maxLength={300}
            autoComplete="street-address"
            {...fieldAttributes("recipientAddress")}
            value={recipient.recipientAddress}
            onChange={(event) => {
              setRecipient({
                ...recipient,
                recipientAddress: event.target.value,
              })
              clearFieldError("recipientAddress");
            }}
          />
          {fieldError("recipientAddress")}
          <LocationPicker
            onPick={(address) => {
              setRecipient((current) => ({
                ...current,
                recipientAddress: address,
              }));
              clearFieldError("recipientAddress");
            }}
          />
          <fieldset>
            <legend>Pickup (where the courier collects it)</legend>
            <label htmlFor="pickupAddress">Pickup address</label>
            <input
              id="pickupAddress"
              minLength={5}
              maxLength={300}
              autoComplete="off"
              {...fieldAttributes("pickupAddress")}
              value={extras.pickupAddress}
              onChange={(event) =>
                updateExtras("pickupAddress", event.target.value)
              }
            />
            {fieldError("pickupAddress")}
            <label htmlFor="pickupContactName">Pickup contact name</label>
            <input
              id="pickupContactName"
              minLength={2}
              maxLength={120}
              {...fieldAttributes("pickupContactName")}
              value={extras.pickupContactName}
              onChange={(event) =>
                updateExtras("pickupContactName", event.target.value)
              }
            />
            {fieldError("pickupContactName")}
            <label htmlFor="pickupContactPhone">Pickup contact phone</label>
            <input
              id="pickupContactPhone"
              autoComplete="off"
              {...fieldAttributes("pickupContactPhone")}
              value={extras.pickupContactPhone}
              onChange={(event) =>
                updateExtras("pickupContactPhone", event.target.value)
              }
            />
            {fieldError("pickupContactPhone")}
            <small>Give all three pickup details, or leave all three empty.</small>
            <label htmlFor="preferredPickupDate">Preferred pickup date</label>
            <input
              id="preferredPickupDate"
              type="date"
              {...fieldAttributes("preferredPickupDate")}
              value={extras.preferredPickupDate}
              onChange={(event) =>
                updateExtras("preferredPickupDate", event.target.value)
              }
            />
            {fieldError("preferredPickupDate")}
          </fieldset>
          <fieldset>
            <legend>What is in the parcel (optional)</legend>
            <label htmlFor="itemDescription">Item description</label>
            <input
              id="itemDescription"
              maxLength={200}
              {...fieldAttributes("itemDescription")}
              value={extras.itemDescription}
              onChange={(event) =>
                updateExtras("itemDescription", event.target.value)
              }
            />
            {fieldError("itemDescription")}
            <label htmlFor="handlingNote">Handling note</label>
            <select
              id="handlingNote"
              {...fieldAttributes("handlingNote")}
              value={extras.handlingNote}
              onChange={(event) =>
                updateExtras("handlingNote", event.target.value)
              }
            >
              <option value="">None</option>
              {handlingNoteSchema.options.map((note) => (
                <option key={note} value={note}>
                  {handlingNoteLabel[note]}
                </option>
              ))}
            </select>
            <label htmlFor="declaredValue">Declared value (LKR)</label>
            <input
              id="declaredValue"
              inputMode="decimal"
              {...fieldAttributes("declaredValue")}
              value={extras.declaredValue}
              onChange={(event) =>
                updateExtras("declaredValue", event.target.value)
              }
            />
            {fieldError("declaredValue")}
            <small>For information only. It does not change the fee.</small>
          </fieldset>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="wizard-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setError("");
                setStep(1);
              }}
            >
              Back
            </button>
            <button className="primary">Review booking</button>
          </div>
        </form>
      )}
      {step === 3 && quote && (
        <form onSubmit={(event) => void confirm(event)}>
          <h2>Review booking</h2>
          <div className="notice booking-summary">
            <p>
              <strong>Route</strong> {quote.originTown} →{" "}
              {quote.destinationTown}
            </p>
            <p>
              <strong>Parcel</strong> {request.weightGrams} g ·{" "}
              {request.lengthMm} × {request.widthMm} × {request.heightMm} mm
            </p>
            <p>
              <strong>Recipient</strong> {recipient.recipientName} ·{" "}
              {recipient.recipientPhone}
            </p>
            <p>
              <strong>Address</strong> {recipient.recipientAddress}
            </p>
            {extras.pickupAddress && (
              <p>
                <strong>Pickup</strong> {extras.pickupAddress} ·{" "}
                {extras.pickupContactName} · {extras.pickupContactPhone}
              </p>
            )}
            {extras.itemDescription && (
              <p>
                <strong>Item</strong> {extras.itemDescription}
              </p>
            )}
            <strong className="quote-total">{money(quote.feeCents)}</strong>
            <p>
              Quote valid until {new Date(quote.expiresAt).toLocaleString()}.
            </p>
          </div>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          <div className="wizard-actions">
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                setAttempted(null);
                setError("");
                setStep(2);
              }}
            >
              Edit recipient
            </button>
            <button className="primary" disabled={pending}>
              {pending
                ? "Confirming booking…"
                : attempted
                  ? "Retry booking"
                  : "Confirm booking"}
            </button>
          </div>
        </form>
      )}
      <p>
        <Link to="/parcels">View your bookings</Link>
      </p>
    </section>
  );
}

export function ParcelList() {
  const [page, setPage] = useState<Awaited<
    ReturnType<typeof listParcels>
  > | null>(null);
  const [cursor, setCursor] = useState<string>();
  const [error, setError] = useState("");
  const load = useCallback(async (next?: string) => {
    setError("");
    setPage(next ? null : null);
    try {
      setPage(await listParcels(next));
      setCursor(next);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <section className="auth-panel parcel-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">Your deliveries</span>
          <h1>
            <span className="title-icon">
              <Icon name="list" />
            </span>
            Booking history
          </h1>
          <p className="muted">Every parcel you have booked, in one place.</p>
        </div>
        <Link className="button-link primary parcel-action" to="/parcels/new">
          Book a delivery
        </Link>
      </div>
      {error && (
        <div role="alert" className="notice error">
          <strong>We couldn’t load your bookings.</strong>
          <p>{error}</p>
          <button className="secondary" onClick={() => void load(cursor)}>
            Try again
          </button>
        </div>
      )}
      {!page && !error ? (
        <p role="status" className="loading-state">
          Loading your bookings…
        </p>
      ) : page?.items.length === 0 && !error ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Icon name="box" />
          </div>
          <h2>No bookings yet</h2>
          <p>Your deliveries will appear here after you confirm a booking.</p>
          <Link className="button-link primary" to="/parcels/new">
            Book your first delivery
          </Link>
        </div>
      ) : (
        <ul className="parcel-list">
          {page?.items.map((parcel) => (
            <li key={parcel.id}>
              <Link to={`/parcels/${parcel.id}`} className="parcel-card">
                <div className="parcel-card-top">
                  <strong>{parcel.trackingNumber}</strong>
                  <span className={statusClass(parcel.status)}>
                    {statusLabel(parcel.status)}
                  </span>
                </div>
                <span className="parcel-route">
                  {parcel.originTown} <span aria-hidden="true">→</span>{" "}
                  {parcel.destinationTown}
                </span>
                <span className="parcel-card-meta">
                  Booked {new Date(parcel.createdAt).toLocaleDateString()} ·{" "}
                  {money(parcel.feeCents)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="page-controls" aria-label="Booking history pages">
        {cursor && (
          <button className="secondary" onClick={() => void load()}>
            First page
          </button>
        )}
        {page?.nextCursor && (
          <button
            className="secondary"
            onClick={() => void load(page.nextCursor!)}
          >
            Next page
          </button>
        )}
      </div>
    </section>
  );
}

export function ParcelDetail() {
  const { id = "" } = useParams();
  const [parcel, setParcel] = useState<Awaited<
    ReturnType<typeof getParcel>
  > | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [receipt, setReceipt] = useState<Awaited<
    ReturnType<typeof getParcelReceipt>
  > | null>(null);
  const [receiptError, setReceiptError] = useState("");
  const [receiptPending, setReceiptPending] = useState(false);
  const loadParcel = useCallback(async () => {
    try {
      setParcel(await getParcel(id));
      setError("");
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, [id]);
  useEffect(() => {
    void loadParcel();
  }, [loadParcel, retry]);
  const realtimeState = usePrivateParcelRealtime(id, {
    onSnapshot: loadParcel,
    onUpdate: (update) =>
      setParcel((current) => {
        if (!current || current.id !== update.parcelId) return current;
        if (
          current.history.some(
            (item) =>
              item.createdAt === update.occurredAt &&
              item.status === update.status,
          )
        )
          return { ...current, status: update.status };
        return {
          ...current,
          status: update.status,
          history: [
            ...current.history,
            {
              status: update.status,
              town: update.town,
              createdAt: update.occurredAt,
            },
          ],
        };
      }),
  });
  async function prepareReceipt() {
    setReceiptPending(true);
    setReceiptError("");
    try {
      setReceipt(await getParcelReceipt(id));
    } catch (reason) {
      setReceiptError(errorMessage(reason));
    } finally {
      setReceiptPending(false);
    }
  }
  if (error)
    return (
      <section className="auth-panel">
        <h1>Booking unavailable</h1>
        <p role="alert">{error}</p>
        <button
          className="secondary"
          onClick={() => setRetry((value) => value + 1)}
        >
          Try again
        </button>
        <p>
          <Link to="/parcels">Back to bookings</Link>
        </p>
      </section>
    );
  if (!parcel)
    return (
      <section className="auth-panel" role="status">
        <h1>Loading booking…</h1>
      </section>
    );
  const shareUrl = `${window.location.origin}/track/${parcel.trackingNumber}`;
  return (
    <section className="auth-panel parcel-page">
      <Link className="back-link" to="/parcels">
        ← Back to booking history
      </Link>
      <div className="detail-heading">
        <div>
          <span className="eyebrow">Delivery details</span>
          <h1>
            <span className="title-icon">
              <Icon name="box" />
            </span>
            {parcel.trackingNumber}
          </h1>
          <p className="muted">
            Booked {new Date(parcel.createdAt).toLocaleString()}
          </p>
        </div>
        <span className={statusClass(parcel.status)}>
          {statusLabel(parcel.status)}
        </span>
      </div>
      <p className="muted" role="status">
        {realtimeState === "connected"
          ? "Live updates connected."
          : realtimeState === "reconnecting"
            ? "Reconnecting live updates…"
            : realtimeState === "offline"
              ? "Live updates offline. Showing the latest saved status."
              : realtimeState === "error"
                ? "Live access unavailable. Refreshing your authorised view."
                : "Connecting live updates…"}
      </p>
      <div className="detail-route">
        <span>
          <small>Pickup</small>
          <strong>{parcel.originTown}</strong>
        </span>
        <span className="route-arrow" aria-hidden="true">
          →
        </span>
        <span>
          <small>Delivery</small>
          <strong>{parcel.destinationTown}</strong>
        </span>
      </div>
      <div className="detail-grid">
        <section className="detail-card">
          <h2>Recipient</h2>
          <p>
            <strong>{parcel.recipientName}</strong>
          </p>
          <p>{parcel.recipientPhone}</p>
          <p>{parcel.recipientAddress}</p>
        </section>
        {parcel.pickupAddress && (
          <section className="detail-card">
            <h2>Pickup</h2>
            <p>
              <strong>{parcel.pickupContactName}</strong>
            </p>
            <p>{parcel.pickupContactPhone}</p>
            <p>{parcel.pickupAddress}</p>
            {parcel.preferredPickupDate && (
              <p>Preferred date: {parcel.preferredPickupDate}</p>
            )}
          </section>
        )}
        {(parcel.itemDescription || parcel.handlingNote) && (
          <section className="detail-card">
            <h2>Item</h2>
            {parcel.itemDescription && <p>{parcel.itemDescription}</p>}
            {parcel.handlingNote && (
              <p>Handling: {handlingNoteLabel[parcel.handlingNote]}</p>
            )}
          </section>
        )}
        <section className="detail-card">
          <h2>Parcel information</h2>
          <dl className="detail-facts">
            <div>
              <dt>Weight</dt>
              <dd>{(parcel.weightGrams / 1000).toFixed(2)} kg</dd>
            </div>
            <div>
              <dt>Dimensions</dt>
              <dd>
                {parcel.lengthMm} × {parcel.widthMm} × {parcel.heightMm} mm
              </dd>
            </div>
            <div>
              <dt>Booking total</dt>
              <dd>{money(parcel.feeCents)}</dd>
            </div>
          </dl>
        </section>
      </div>
      <section className="detail-card timeline-card">
        <h2>Tracking timeline</h2>
        {parcel.history.length === 0 ? (
          <p className="muted">No tracking updates have been recorded yet.</p>
        ) : (
          <ol className="history-list">
            {parcel.history.map((item, index) => (
              <li key={`${item.createdAt}-${index}`}>
                <span className="timeline-dot" aria-hidden="true" />
                <div>
                  <strong>{statusLabel(item.status)}</strong>
                  <span>
                    {item.town} · {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="detail-card tracking-share">
        <h2>Public tracking</h2>
        <p className="muted">
          Share this link so someone can follow the delivery status.
        </p>
        <label htmlFor="shareLink">Tracking link</label>
        <input
          id="shareLink"
          readOnly
          value={shareUrl}
          onFocus={(event) => event.currentTarget.select()}
        />
      </section>
      <section className="detail-card receipt-card">
        <h2>Delivery receipt</h2>
        {parcel.status !== "DELIVERED" ? (
          <p className="muted">
            Your receipt will become available after this parcel is delivered.
          </p>
        ) : receipt ? (
          <>
            <p className="muted">
              Receipt {receipt.receiptReference} · link expires{" "}
              {new Date(receipt.expiresAt).toLocaleTimeString()}
            </p>
            <a
              className="button-link primary"
              href={receipt.downloadUrl}
              target="_blank"
              rel="noreferrer"
              download
              onClick={(event) => {
                if (Date.now() < new Date(receipt.expiresAt).getTime()) return;
                event.preventDefault();
                void prepareReceipt();
              }}
            >
              {Date.now() < new Date(receipt.expiresAt).getTime()
                ? "Download PDF receipt"
                : "Refresh receipt link"}
            </a>
          </>
        ) : (
          <>
            <p className="muted">
              Your completed delivery receipt is stored securely and can be
              requested whenever you need it.
            </p>
            {receiptError && (
              <p role="alert" className="field-error">
                {receiptError}
              </p>
            )}
            <button
              className="secondary"
              disabled={receiptPending}
              onClick={() => void prepareReceipt()}
            >
              {receiptPending
                ? "Preparing receipt…"
                : receiptError
                  ? "Try again"
                  : "Get PDF receipt"}
            </button>
          </>
        )}
      </section>
    </section>
  );
}

export function PublicTracking() {
  const { trackingNumber = "" } = useParams();
  const [data, setData] = useState<Awaited<
    ReturnType<typeof getTracking>
  > | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const loadTracking = useCallback(async () => {
    try {
      const next = await getTracking(trackingNumber);
      setData(next);
      setError("");
    } catch (reason) {
      setError(errorMessage(reason));
    }
  }, [trackingNumber]);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 15000;
    const fetchStatus = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        if (!stopped) await loadTracking();
      } catch (reason) {
        if (!stopped) setError(errorMessage(reason));
      }
      if (!stopped) {
        timer = setTimeout(fetchStatus, delay);
        delay = Math.min(delay * 2, 60000);
      }
    };
    const visibility = () => {
      if (document.visibilityState === "visible") {
        if (timer) clearTimeout(timer);
        void fetchStatus();
      } else if (timer) clearTimeout(timer);
    };
    document.addEventListener("visibilitychange", visibility);
    void fetchStatus();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [loadTracking, retry]);
  const realtimeState = usePublicParcelRealtime(trackingNumber, {
    onSnapshot: loadTracking,
    onUpdate: (update) =>
      setData((current) => {
        if (!current) return current;
        if (
          current.history.some(
            (item) =>
              item.createdAt === update.occurredAt &&
              item.status === update.status,
          )
        )
          return { ...current, status: update.status };
        return {
          ...current,
          status: update.status,
          history: [
            ...current.history,
            {
              status: update.status,
              town: update.town,
              createdAt: update.occurredAt,
            },
          ],
        };
      }),
  });
  const stepIndex = data ? TRACKING_STEPS.indexOf(data.status) : -1;
  const problem = data?.status === "FAILED" || data?.status === "CANCELLED";
  return (
    <section className="auth-panel track-panel">
      <span className="eyebrow">SwiftDrop tracking</span>
      <h1 className="tracking-no">{trackingNumber}</h1>
      <p className={`live-indicator live-${realtimeState}`} role="status">
        {realtimeState === "connected"
          ? "Live tracking connected."
          : realtimeState === "reconnecting"
            ? "Reconnecting live tracking…"
            : realtimeState === "offline"
              ? "Live tracking offline. Automatic refresh is still active."
              : realtimeState === "error"
                ? "Live tracking unavailable. Automatic refresh is still active."
                : "Connecting live tracking…"}
      </p>
      {error && (
        <div role="alert" className="notice error">
          {error}
          <button
            className="secondary compact"
            onClick={() => setRetry((value) => value + 1)}
          >
            Try again
          </button>
        </div>
      )}
      {data && (
        <>
          <div className="track-card">
            <div className="track-card-top">
              <div>
                <span className="fine">Current status</span>
                <strong className="track-status">
                  {statusLabel(data.status)}
                </strong>
              </div>
              <span className={statusClass(data.status)}>
                {statusLabel(data.status)}
              </span>
            </div>
            <div className="detail-route">
              <span>
                <small>From</small>
                <strong>{data.originTown}</strong>
              </span>
              <span className="route-arrow" aria-hidden="true">
                →
              </span>
              <span>
                <small>To</small>
                <strong>{data.destinationTown}</strong>
              </span>
            </div>
            {!problem && (
              <ol className="progress-steps" aria-label="Delivery progress">
                {TRACKING_STEPS.map((step, index) => (
                  <li
                    key={step}
                    className={
                      index < stepIndex
                        ? "done"
                        : index === stepIndex
                          ? "current"
                          : undefined
                    }
                    aria-current={index === stepIndex ? "step" : undefined}
                  >
                    <span aria-hidden="true" />
                    {statusLabel(step)}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <h2 className="section-title">Updates</h2>
          <ol className="history-list timeline">
            {[...data.history].reverse().map((item, index) => (
              <li
                key={`${item.createdAt}-${index}`}
                className={index === 0 ? "latest" : undefined}
              >
                <span className="timeline-dot" aria-hidden="true" />
                <div>
                  <strong>{statusLabel(item.status)}</strong>
                  <span>
                    {item.town} · {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

export { AdminZones, AdminPricing } from "../pricing/index.js";
