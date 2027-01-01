import {tr} from "./locale.js";
const $ = id => document.getElementById(id);
const form = document.querySelector("form");
const login = form.id === "loginForm";
const notice = $("errorMessage");
const buttons = document.querySelectorAll("button:not(.displayTools button)");
const setBusy = busy => buttons.forEach(button => button.disabled = busy);
setBusy(true);
let firebase;
let busy = false;

$("togglePassword").onchange = event => {
    for (const field of [$("password"), $("confirmPassword")]) {
        if (field) field.type = event.target.checked ? "text" : "password";
    }
};

async function run(action) {
    if (!firebase || busy) return;
    busy = true;
    setBusy(true);
    notice.textContent = tr("Please wait…");
    try {
        await action(firebase);
    } catch (error) {
        const messages = {
            "auth/email-already-in-use": "This email is registered. Log in or reset your password.",
            "auth/weak-password": "Choose a stronger password.",
            "auth/invalid-email": "Check the email address.",
            "auth/invalid-credential": "Check your email address and password.",
            "auth/too-many-requests": "Too many attempts. Please wait before retrying.",
            "auth/popup-closed-by-user": "Google sign-in cancelled.",
            "auth/popup-blocked": "Allow pop-ups to sign in with Google.",
            "auth/unauthorized-domain": "Sign-in is unavailable on this domain."
        };
        notice.textContent = messages[error.code] || "Could not complete this request. Check your connection and try again.";
    } finally {
        busy = false;
        setBusy(false);
    }
}

async function completeLogin({auth, sdk}, user) {
    if (user.emailVerified) {
        location.replace("dashboard.html");
        return;
    }
    try {
        await sdk.sendEmailVerification(user);
        notice.textContent = tr("Check your inbox for a verification link, then sign in again.");
    } catch {
        notice.textContent = "Verify your email before signing in. Another link could not be sent yet.";
    } finally {
        await sdk.signOut(auth);
    }
}

form.onsubmit = event => {
    event.preventDefault();
    run(async client => {
        const {auth, sdk} = client;
        const email = $("email").value.trim();
        const password = $("password").value;
        if (login) {
            const {user} = await sdk.signInWithEmailAndPassword(auth, email, password);
            return completeLogin(client, user);
        }
        const name = $("name").value.trim();
        if (!name) {
            notice.textContent = "Enter your name.";
            return;
        }
        if (password !== $("confirmPassword").value) {
            notice.textContent = tr("Passwords do not match.");
            return;
        }
        const {user} = await sdk.createUserWithEmailAndPassword(auth, email, password);
        try {
            await sdk.updateProfile(user, {displayName: name});
            await sdk.sendEmailVerification(user);
            notice.textContent = tr("Account created. Verify the link in your inbox, then log in.");
            form.reset();
            $("togglePassword").dispatchEvent(new Event("change"));
        } catch {
            notice.textContent = "Account created. Log in to request a verification link and finish your profile.";
        } finally {
            await sdk.signOut(auth);
        }
    });
};

if (login) {
    $("forgotPassword").onclick = () => {
        if (!$("email").reportValidity()) return;
        run(async ({auth,sdk}) => {
            await sdk.sendPasswordResetEmail(auth, $("email").value.trim());
            notice.textContent = "If the account is eligible, check its inbox for a reset link.";
        });
    };
    $("googleBtn").onclick = () => run(async client => {
        const result = await client.sdk.signInWithPopup(client.auth, client.provider);
        await completeLogin(client, result.user);
    });
}

try {
    firebase = await import("../firebase/firebase.js");
    setBusy(false);
    notice.textContent = location.search === "?verify=1" ? "Verify your email before continuing." : "";
} catch {
    notice.textContent = "Sign-in unavailable. Check your connection or try the guest demo.";
}
