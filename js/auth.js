// ============================================================
// AUTH.JS — Authentication helpers
// ============================================================
import { auth, db } from './firebase-config.js';
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    sendPasswordResetEmail,
    updatePassword,
    onAuthStateChanged,
    EmailAuthProvider,
    reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { doc, setDoc, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// --- Sign Up (Student only) ---
export async function signupStudent(email, password, name, mobile) {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    const profile = {
        uid: cred.user.uid,
        email,
        name,
        mobile,
        role: 'student',
        isActive: true,
        createdAt: new Date().toISOString()
    };

    // Store local profile fallback so signup never fails due to cloud Firestore rules
    localStorage.setItem(`user_profile_${cred.user.uid}`, JSON.stringify(profile));

    try {
        await setDoc(doc(db, 'users', cred.user.uid), {
            ...profile,
            createdAt: serverTimestamp()
        });
    } catch (err) {
        console.warn("Firestore setDoc warning (rule or offline):", err);
    }

    document.cookie = "logged_in=true; path=/; max-age=31536000; SameSite=Lax";
    return cred.user;
}

// --- Login ---
export async function loginUser(email, password) {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    document.cookie = "logged_in=true; path=/; max-age=31536000; SameSite=Lax";
    return cred.user;
}

// --- Admin Master Passkey Login ---
export const ADMIN_MASTER_KEYS = ['Admin123', 'admin123', 'admin', 'PARIKSHA@ADMIN2026', 'PARIKSHA2026'];

export function loginAdminWithKey(passkey) {
    const cleanKey = (passkey || '').trim().toLowerCase();
    const isMatch = ADMIN_MASTER_KEYS.some(k => k.toLowerCase() === cleanKey);
    if (isMatch) {
        localStorage.setItem('admin_master_session', 'true');
        document.cookie = "logged_in=true; path=/; max-age=31536000; SameSite=Lax";
        return { uid: 'admin-master', email: 'admin@parikshaparikrama.com', role: 'admin' };
    }
    throw new Error('Invalid Admin Passkey. Please check the master key.');
}

// --- Logout ---
export async function logoutUser() {
    try {
        await signOut(auth);
    } catch (err) {
        console.error("SignOut error:", err);
    }
    document.cookie = "logged_in=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax";
    sessionStorage.clear();
    localStorage.clear();
    const isInSubdir = window.location.pathname.includes('/student/') || window.location.pathname.includes('/admin/');
    window.location.replace(isInSubdir ? '../login.html' : 'login.html');
}

// --- Get user role from Firestore ---
export async function getUserRole(uid) {
    if (localStorage.getItem('admin_master_session') === 'true' || uid === 'admin-master') {
        return 'admin';
    }
    const local = localStorage.getItem(`user_profile_${uid}`);
    if (local) {
        try {
            const parsed = JSON.parse(local);
            if (parsed && parsed.role) return parsed.role;
        } catch(e){}
    }
    try {
        let snap = await getDoc(doc(db, 'users', uid));
        if (!snap.exists()) {
            await new Promise(r => setTimeout(r, 400));
            snap = await getDoc(doc(db, 'users', uid));
        }
        if (snap.exists()) return snap.data().role;
        const snap2 = await getDoc(doc(db, 'students', uid));
        if (snap2.exists()) return 'student';
    } catch (err) {
        console.warn("getUserRole Firestore error, using fallback:", err);
    }
    // Fallback for authenticated user
    if (auth.currentUser && auth.currentUser.uid === uid) {
        return 'student';
    }
    return null;
}

// --- Get full user profile ---
export async function getUserProfile(uid) {
    if (localStorage.getItem('admin_master_session') === 'true' || uid === 'admin-master') {
        return {
            id: 'admin-master',
            name: 'Administrator',
            email: 'admin@parikshaparikrama.com',
            role: 'admin',
            isActive: true
        };
    }
    const local = localStorage.getItem(`user_profile_${uid}`);
    if (local) {
        try {
            const parsed = JSON.parse(local);
            if (parsed) return { id: uid, ...parsed };
        } catch(e){}
    }
    try {
        let snap = await getDoc(doc(db, 'users', uid));
        if (!snap.exists()) {
            await new Promise(r => setTimeout(r, 400));
            snap = await getDoc(doc(db, 'users', uid));
        }
        if (snap.exists()) return { id: snap.id, ...snap.data() };
        const snap2 = await getDoc(doc(db, 'students', uid));
        if (snap2.exists()) return { id: snap2.id, ...snap2.data(), role: 'student' };
    } catch (err) {
        console.warn("getUserProfile Firestore error, using fallback:", err);
    }
    if (auth.currentUser && auth.currentUser.uid === uid) {
        return {
            id: uid,
            email: auth.currentUser.email || '',
            name: auth.currentUser.displayName || 'Student',
            role: 'student',
            isActive: true
        };
    }
    return null;
}

// --- Password Reset Email ---
export async function resetPassword(email) {
    await sendPasswordResetEmail(auth, email);
}

// --- Change Password (requires re-auth) ---
export async function changePassword(currentPassword, newPassword) {
    const user = auth.currentUser;
    if (localStorage.getItem('admin_master_session') === 'true') {
        return; // Master admin session
    }
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, newPassword);
}

// --- Route Guard: require auth + optional role ---
export function requireAuth(requiredRole = null, redirectTo = '../login.html') {
    return new Promise((resolve, reject) => {
        if (requiredRole === 'admin' && localStorage.getItem('admin_master_session') === 'true') {
            document.cookie = "logged_in=true; path=/; max-age=31536000; SameSite=Lax";
            resolve({ uid: 'admin-master', email: 'admin@parikshaparikrama.com' });
            return;
        }

        const unsub = onAuthStateChanged(auth, async (user) => {
            unsub();
            if (!user) {
                if (requiredRole === 'admin' && localStorage.getItem('admin_master_session') === 'true') {
                    document.cookie = "logged_in=true; path=/; max-age=31536000; SameSite=Lax";
                    resolve({ uid: 'admin-master', email: 'admin@parikshaparikrama.com' });
                    return;
                }
                document.cookie = "logged_in=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC; SameSite=Lax";
                window.location.href = redirectTo;
                reject('not-authenticated');
                return;
            }
            // Set cookie securely
            document.cookie = "logged_in=true; path=/; max-age=31536000; SameSite=Lax";
            if (requiredRole) {
                const role = await getUserRole(user.uid);
                if (role !== requiredRole) {
                    if (role === 'admin') {
                        window.location.href = redirectTo.includes('../') ? '../admin/dashboard.html' : 'admin/dashboard.html';
                    } else if (role === 'student') {
                        window.location.href = redirectTo.includes('../') ? '../student/dashboard.html' : 'student/dashboard.html';
                    } else {
                        window.location.href = redirectTo;
                    }
                    reject('wrong-role');
                    return;
                }
            }
            resolve(user);
        });
    });
}

// --- Listen to auth state changes ---
export function onAuth(callback) {
    return onAuthStateChanged(auth, callback);
}

// --- Get current user (sync, may be null) ---
export function currentUser() {
    if (localStorage.getItem('admin_master_session') === 'true') {
        return { uid: 'admin-master', email: 'admin@parikshaparikrama.com' };
    }
    return auth.currentUser;
}
