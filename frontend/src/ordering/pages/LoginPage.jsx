import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { useAppState } from "../context/AppState.jsx";
import Button from "../components/ui/Button.jsx";
import Icon from "../components/ui/Icon.jsx";

/** Phone-OTP login against THIS restaurant's own Firebase project (public web config from the registry).
 * The resulting restaurant token is stored only under this restaurant's namespace. */
export default function LoginPage() {
  const nav = useNavigate();
  const returnTo = useLocation().state?.from;
  const { auth, api, restaurant, base } = useAppState();
  const fb = restaurant.auth?.type === "firebase-phone" ? restaurant.auth.firebase : null;
  const [step, setStep] = useState("phone");
  const [phone, setPhone] = useState(""); const [name, setName] = useState(""); const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false); const [timer, setTimer] = useState(0);
  const confirmRef = useRef(null); const fbRef = useRef(null);
  useEffect(() => { if (timer <= 0) return undefined; const id = setInterval(() => setTimer((t) => t - 1), 1000); return () => clearInterval(id); }, [timer]);
  useEffect(() => () => { try { window.ezrRecaptcha?.clear(); } catch { /* */ } window.ezrRecaptcha = null; }, []);

  const head = (
    <>
      <button type="button" className="icon-btn" onClick={() => nav(-1)} aria-label="Back"><Icon name="back" /></button>
      <div className="welcome" style={{ marginBottom: 18 }}>
        <div className="auth-brand">{restaurant.logo && <img src={restaurant.logo} alt={restaurant.name} width="72" height="72" />}<span className="auth-name">{restaurant.name}</span></div>
        <h3>{step === "phone" ? "Log in to order" : "Verify your number"}</h3>
        <p className="muted small" style={{ marginTop: 4 }}>{step === "phone" ? "We'll text you a one-time code" : `Code sent to +91 ${phone}`}</p>
      </div>
    </>
  );
  if (!fb) {
    return <div className="auth">{head}<div className="notice" role="status">Login for {restaurant.name} isn't set up in ezRunner yet, so ordering isn't available here. See docs/CONNECTING_A_RESTAURANT.md (Firebase web config).</div></div>;
  }

  const sdk = async () => {
    if (fbRef.current) return fbRef.current;
    const [{ initializeApp, getApps, getApp }, authMod] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const appName = `ezr-${restaurant.slug}`; // one Firebase app PER restaurant — sessions never mix
    const app = getApps().some((a) => a.name === appName) ? getApp(appName) : initializeApp(fb, appName);
    fbRef.current = { auth: authMod.getAuth(app), ...authMod };
    return fbRef.current;
  };
  const send = async () => {
    if (phone.length !== 10) return toast.error("Enter a valid 10-digit phone number");
    setLoading(true);
    try {
      const f = await sdk();
      if (!window.ezrRecaptcha) window.ezrRecaptcha = new f.RecaptchaVerifier(f.auth, "ezr-recaptcha", { size: "invisible" });
      confirmRef.current = await f.signInWithPhoneNumber(f.auth, `+91${phone}`, window.ezrRecaptcha);
      setStep("otp"); setTimer(120); toast.success(`OTP sent to +91 ${phone}`);
    } catch (e) { try { window.ezrRecaptcha?.clear(); } catch { /* */ } window.ezrRecaptcha = null; toast.error(e.message || "Failed to send OTP"); }
    finally { setLoading(false); }
  };
  const verify = async () => {
    if (otp.length !== 6 || !confirmRef.current) return toast.error(otp.length !== 6 ? "Enter the 6-digit OTP" : "Please resend the OTP");
    setLoading(true);
    try {
      await confirmRef.current.confirm(otp);
      const data = await api.firebaseVerify(await fbRef.current.auth.currentUser.getIdToken(), name.trim());
      auth.login(data); toast.success(`Welcome${data.name ? `, ${data.name}` : ""}!`);
      nav(returnTo || base, { replace: true });
    } catch (e) {
      if (e.code === "auth/invalid-verification-code") toast.error("Wrong OTP. Try again.");
      else if (e.code === "auth/code-expired") { toast.error("OTP expired — resend it"); setStep("phone"); setOtp(""); }
      else toast.error(e.message || "Login failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="auth">
      <div id="ezr-recaptcha" />
      {head}
      {step === "phone" ? (
        <>
          <label className="field"><span>Your name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="name" /></label>
          <div className="field"><span>Phone number</span><div className="phone-in"><div className="cc">+91</div>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} onKeyDown={(e) => e.key === "Enter" && send()} inputMode="numeric" autoFocus placeholder="98765 43210" aria-label="Phone number" autoComplete="tel-national" /></div></div>
          <Button onClick={send} loading={loading} style={{ marginTop: 8 }}>{loading ? "Please wait…" : "Send OTP"}</Button>
        </>
      ) : (
        <>
          <input className={`otp-in${otp.length === 6 ? " full" : ""}`} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} onKeyDown={(e) => e.key === "Enter" && verify()} placeholder="• • • • • •" inputMode="numeric" autoFocus autoComplete="one-time-code" aria-label="6-digit OTP" />
          <Button onClick={verify} loading={loading} style={{ marginTop: 18 }}>{loading ? "Please wait…" : "Verify & continue"}</Button>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
            <button type="button" className="link-btn" onClick={() => { setStep("phone"); setOtp(""); confirmRef.current = null; }}>← Change number</button>
            <button type="button" className="link-btn" onClick={() => { setStep("phone"); setTimeout(send, 50); }} disabled={timer > 0}>{timer > 0 ? `Resend in ${timer}s` : "Resend OTP"}</button>
          </div>
        </>)}
    </div>
  );
}
