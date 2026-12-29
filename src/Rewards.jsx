import React, { useEffect, useState, useRef } from "react";
import {
  ScanLine,
  QrCode,
  Search,
  Check,
  RefreshCw,
  ChevronRight,
  Wallet,
} from "lucide-react";
import "./rewards.css";
function Camera({ choose }) {
  const ref = useRef(null);
  const [message, setMessage] = useState("Starting camera…");
  useEffect(() => {
    let stopped = false,
      stream,
      timer;
    async function start() {
      try {
        const { default: decode } = await import("jsqr");
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = ref.current;
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        setMessage("Center the member QR in the frame.");
        const canvas = document.createElement("canvas");
        const c = canvas.getContext("2d", { willReadFrequently: true });
        canvas.width = canvas.height = 540;
        timer = setInterval(() => {
          const w = video.videoWidth,
            h = video.videoHeight,
            s = Math.min(w, h);
          if (!s || stopped) return;
          c.drawImage(video, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 540, 540);
          const qr = decode(c.getImageData(0, 0, 540, 540).data, 540, 540);
          if (!qr) return;
          if (/^RM-[a-f0-9-]{36}$/.test(qr.data)) {
            clearInterval(timer);
            choose(qr.data.slice(3));
          } else setMessage("Use the member card QR, not the sign-up code.");
        }, 180);
      } catch {
        setMessage(
          "Camera unavailable. Close this window and search by name or phone.",
        );
      }
    }
    start();
    return () => {
      stopped = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <>
      <div className="viewfinder">
        <video ref={ref} playsInline muted />
      </div>
      <p role="status">{message}</p>
    </>
  );
}
export default function Rewards({ client }) {
  const [mode, setMode] = useState(""),
    [query, setQuery] = useState(""),
    [member, setMember] = useState(null),
    [results, setResults] = useState([]),
    [rid, setRid] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("");
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [directoryError, setDirectoryError] = useState("");
  const reload = () => setRefresh((n) => n + 1);
  function list(term = "") {
    setQuery(term);
    setFilter(term.trim());
    setOffset(0);
    setMember(null);
    setMsg("");
    reload();
  }
  useEffect(() => {
    if (member || mode || busy) return;
    let live = true;
    async function load() {
      setLoading(true);
      try {
        const { data, error } = await client.rpc("rewards_directory", {
          search_term: filter,
          page_start: offset,
        });
        if (!live) return;
        if (error) throw error;
        setResults(data);
        setDirectoryError("");
      } catch (error) {
        if (live) {
          setDirectoryError(error.message || "Couldn't load members.");
          setResults([]);
        }
      } finally {
        if (live) setLoading(false);
      }
    }
    load();
    const onFocus = () => {
      if (!document.hidden) reload();
    };
    window.addEventListener("focus", onFocus);
    const timer = setInterval(onFocus, 30000);
    return () => {
      live = false;
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [client, member, mode, busy, offset, filter, refresh]);
  const dialog = useRef(null),
    lock = useRef(false);
  useEffect(() => {
    if (mode) {
      dialog.current.showModal();
      dialog.current.scrollTop = 0;
    } else dialog.current.close();
  }, [mode]);
  function close() {
    if (lock.current) return;
    setMember(null);
    setMode("");
    setMsg("");
    reload();
  }
  async function request(args) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMsg("");
    const saving = !!args.kind || !!args.undo_id;
    if (!saving) setMode("loading");
    try {
      // Older member responses support only a linked pickup. Never retry a failed write.
      const linkedOnly = args.kind === "pickup" && !args.revision && args.rid;
      const { data, error } = await client.rpc(
        args.kind && !linkedOnly ? "confirm_reward_purchase" : "manage_rewards",
        linkedOnly ? { mid: args.mid, rid: args.rid } : args,
      );
      if (error) throw error;
      if (!data?.id) throw Error("Reopen the member to load their balance.");
      setMember(data);
      setRid(data.rentals.length === 1 ? data.rentals[0].id : "");
      setKind(data.revision ? "" : "pickup");
      setMode(saving ? "receipt" : "confirm");
      if (saving)
        setMsg(
          args.undo_id
            ? "Point removed."
            : data.points % 4
              ? "Point added."
              : "Point added. A 25% code is ready.",
        );
    } catch (e) {
      setMode("error");
      setMsg(e.message || "Check recent activity before retrying.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const next = member ? (member.points % 4) + 1 : 0;
  return (
    <div className="rm-rewards">
      <div className="rm-actions">
        <button type="button" disabled={busy} onClick={() => setMode("scan")}>
          <ScanLine />
          Scan member card
        </button>
        <button type="button" onClick={() => setMode("show")}>
          <QrCode />
          Show signup QR
        </button>
      </div>
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        aria-label={
          mode === "scan"
            ? "Scan member card"
            : mode === "show"
              ? "Join RentMe CT Rewards"
              : mode === "confirm"
                ? "Confirm purchase"
                : "Member rewards"
        }
      >
        {mode !== "confirm" && mode !== "receipt" && (
          <button type="button" disabled={busy} onClick={close}>
            Close
          </button>
        )}
        {mode === "loading" && <p role="status">Opening member…</p>}
        {mode === "error" && <p role="alert">{msg}</p>}
        {member && (mode === "confirm" || mode === "receipt") && (
          <div className="rm-review">
            <h2>{member.name}</h2>
            <div className="rm-identity">
              {member.phone} · {member.points} lifetime{" "}
              {member.points === 1 ? "point" : "points"}
            </div>
            {mode === "confirm" ? (
              <>
                <div className="rm-balance">
                  <span>After confirmation</span>
                  <strong>
                    {next} of 4{next === 4 ? " · 25% off" : ""}
                  </strong>
                </div>
                <div
                  className="rm-options"
                  role="group"
                  aria-label="Purchase type"
                >
                  <button
                    type="button"
                    aria-pressed={kind === "walkin"}
                    disabled={busy || !member.revision}
                    onClick={() => setKind("walkin")}
                  >
                    Walk-in
                  </button>
                  <button
                    type="button"
                    aria-pressed={kind === "pickup"}
                    disabled={busy}
                    onClick={() => setKind("pickup")}
                  >
                    Online pickup
                  </button>
                </div>
                {kind === "pickup" &&
                  (member.rentals.length ? (
                    <select
                      aria-label="Rental pickup"
                      value={rid}
                      onChange={(e) => setRid(e.target.value)}
                      disabled={busy}
                    >
                      <option value="">Choose a pickup</option>
                      {member.rentals.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.pickup_date} · {r.name} · {r.id.slice(0, 6)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p>No uncredited pickups for this phone number.</p>
                  ))}
                <p>
                  {!member.revision
                    ? "Walk-in credit is unavailable. Select a recorded pickup to add one point."
                    : kind === "walkin"
                      ? "Add one point for a paid walk-in rental. Use Online pickup for a recorded rental."
                      : kind === "pickup"
                        ? "Confirm the selected pickup to add one point."
                        : "Choose how the customer rented to add one point."}
                </p>
                <button
                  type="button"
                  className="rm-add"
                  disabled={busy || !kind || (kind === "pickup" && !rid)}
                  onClick={() =>
                    request({
                      mid: member.id,
                      kind,
                      rid: kind === "pickup" ? rid : null,
                      revision: member.revision,
                    })
                  }
                >
                  <Check size={19} />
                  {busy ? "Saving…" : "Confirm purchase"}
                </button>
              </>
            ) : (
              <p role="status">{msg}</p>
            )}
            <button type="button" disabled={busy} onClick={close}>
              {mode === "receipt" ? "Done" : "Cancel"}
            </button>
            {member.coupons.map((code) => (
              <div className="rm-code" key={code}>
                <strong>25% off</strong>
                <code>{code}</code>
              </div>
            ))}
            <h4>Recent activity</h4>
            {member.history.map((h) => (
              <div key={h.id} className="rm-row">
                <span>
                  {h.walk_in
                    ? "Walk-in"
                    : h.pickup_date + " · " + h.rental.slice(0, 6)}
                  <br />
                  {h.reversed
                    ? "Reversed"
                    : "+1 on " + new Date(h.awarded).toLocaleDateString()}
                </span>
                {!h.reversed && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Remove this point? If needed, the latest unused coupon will be cancelled.",
                        )
                      )
                        request({ mid: member.id, undo_id: h.id });
                    }}
                  >
                    Undo
                  </button>
                )}
              </div>
            ))}

            {!member.history.length && <p>No points recorded yet.</p>}
          </div>
        )}
        {mode === "scan" ? (
          <Camera
            choose={(mid) => {
              setMember(null);
              request({ mid });
            }}
          />
        ) : mode === "show" ? (
          <>
            <h2>RentMe CT Rewards</h2>
            <p>Scan to join or open your card</p>
            <img
              src="https://rentmect.com/rewards/counter.svg"
              alt="Scan to join RentMe CT Rewards"
            />
            <strong>rentmect.com/rewards</strong>
            <p>Four rentals earn 25% off a future base rate.</p>
            <a
              href="https://rentmect.com/rewards/counter.pdf"
              target="_blank"
              rel="noopener"
            >
              Print signup QR (PDF)
            </a>
          </>
        ) : null}
      </dialog>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          list(query);
        }}
      >
        <input
          type="search"
          aria-label="Full name or phone"
          placeholder="Full name or phone"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setMember(null);
            if (!e.target.value) list();
            else if (e.target.value.trim().length >= 2) {
              setFilter(e.target.value.trim());
              setOffset(0);
            }
            setMsg("");
          }}
          disabled={busy}
        />
        <button
          disabled={busy || query.trim().length < 2}
          aria-label="Search members"
        >
          <Search />
        </button>
      </form>
      <>
        <div className="rm-row rm-heading">
          <strong>
            {filter ? "Results for “" + filter + "”" : "Rewards members"}
          </strong>
          <button
            type="button"
            onClick={reload}
            aria-label="Refresh members"
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh
          </button>
        </div>
        {directoryError && <p role="alert">{directoryError}</p>}
        {!results.length && !directoryError && (
          <p>
            {loading
              ? "Loading members…"
              : filter
                ? "No matching members."
                : "No members yet. Show the signup QR to enroll a customer."}
          </p>
        )}
        <div className="rm-directory">
          {results.slice(0, 20).map((m) => (
            <button
              type="button"
              key={m.id}
              className="rm-member"
              onClick={() => request({ mid: m.id })}
            >
              <span>
                <strong>{m.full_name}</strong>
                <small>{m.phone}</small>
                {m.apple_wallet && (
                  <small className="rm-apple">
                    <Wallet size={14} />
                    Apple Wallet
                  </small>
                )}
              </span>
              <span className="rm-progress">
                {m.points % 4 || (m.available ? 4 : 0)} of 4
                {!!m.available && <small>25% ready</small>}
              </span>
              <ChevronRight size={18} />
            </button>
          ))}
        </div>
        {(offset > 0 || results.length > 20) && (
          <div className="rm-actions">
            <button
              type="button"
              disabled={!offset || loading}
              onClick={() => setOffset(offset - 20)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={results.length <= 20 || loading}
              onClick={() => setOffset(offset + 20)}
            >
              Next
            </button>
          </div>
        )}
      </>
    </div>
  );
}
