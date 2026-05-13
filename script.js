

// استيراد مكتبات Firebase
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, push, onValue, remove } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, RecaptchaVerifier, multiFactor, PhoneAuthProvider, PhoneMultiFactorGenerator } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

 // Your web app's Firebase configuration
  const firebaseConfig = {
    apiKey: "AIzaSyDxePLFfQm05nM-MHr2Zhy2cFs6GXyhHSw",
    authDomain: "grocery-inventory-7c37f.firebaseapp.com",
    databaseURL: "https://grocery-inventory-7c37f-default-rtdb.firebaseio.com",
    projectId: "grocery-inventory-7c37f",
    storageBucket: "grocery-inventory-7c37f.firebasestorage.app",
    messagingSenderId: "851011769175",
    appId: "1:851011769175:web:ce93304683676e2e622412"
  };

// تهيئة Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
const firestore = getFirestore(app);

// تهيئة reCAPTCHA للمصادقة الثنائية
window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
    size: 'invisible',
    callback: (response) => {
        console.log("reCAPTCHA solved");
    }
});

// إدارة حالة المصادقة
onAuthStateChanged(auth, (user) => {
    if (user) {
        // المستخدم مسجل دخول
        document.getElementById("loginContainer").style.display = "none";
        document.getElementById("mainContainer").style.display = "block";
        document.getElementById("logoutBtn").style.display = "block";
        
        // التحقق من MFA
        checkMFA(user);
    } else {
        // المستخدم غير مسجل
        document.getElementById("loginContainer").style.display = "block";
        document.getElementById("mainContainer").style.display = "none";
        document.getElementById("logoutBtn").style.display = "none";
    }
});

// تسجيل الدخول
document.getElementById("loginBtn").addEventListener("click", async () => {
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;
    try {
        await signInWithEmailAndPassword(auth, email, password);
        await verifyTOTP();
        showNotification("تم تسجيل الدخول بنجاح!", "success");
    } catch (error) {
        showNotification("خطأ في تسجيل الدخول: " + error.message, "error");
    }
});

// تسجيل جديد
document.getElementById("registerBtn").addEventListener("click", () => {
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;
    createUserWithEmailAndPassword(auth, email, password)
        .then(() => {
            showNotification("تم التسجيل بنجاح!", "success");
        })
        .catch((error) => {
            showNotification("خطأ في التسجيل: " + error.message, "error");
        });
});

// خروج
document.getElementById("logoutBtn").addEventListener("click", () => {
    signOut(auth).then(() => {
        showNotification("تم تسجيل الخروج!", "success");
    });
});

// تسجيل الدخول بحساب جوجل
document.getElementById("googleBtn").addEventListener("click", () => {
    const provider = new GoogleAuthProvider();
    signInWithPopup(auth, provider)
        .then((result) => {
            showNotification("تم تسجيل الدخول بحساب جوجل بنجاح!", "success");
        })
        .catch((error) => {
            showNotification("خطأ في تسجيل الدخول بجوجل: " + error.message, "error");
        });
});

// زر إعداد MFA
document.getElementById("setupMFA").addEventListener("click", () => {
    showMFASetup();
});

// وظيفة التحقق من MFA
async function checkMFA(user) {
    console.log("Checking MFA for user:", user.uid);
    const mfaUser = multiFactor(user);
    const userDoc = await getDoc(doc(firestore, 'users', user.uid));
    const hasTOTP = userDoc.exists() && userDoc.data().totpSecret;
    console.log("MFA enrolled factors:", mfaUser.enrolledFactors.length, "Has TOTP:", hasTOTP);
    
    if (mfaUser.enrolledFactors.length === 0 && !hasTOTP) {
        // لا يوجد MFA، عرض خيار إضافته
        console.log("No MFA found, showing setup");
        showMFASetup();
    }
}

// عرض إعداد MFA
function showMFASetup() {
    const choice = confirm("هل تريد إضافة مصادقة ثنائية؟ اختر OK لـ SMS أو Cancel لـ Google Authenticator.");
    if (choice) {
        const phone = prompt("أدخل رقم هاتفك للمصادقة الثنائية (مثال: +966501234567):");
        if (phone) {
            setupMFA(phone);
        }
    } else {
        setupGoogleAuthenticator();
    }
}

// إعداد Google Authenticator
async function setupGoogleAuthenticator() {
    const secret = otplib.authenticator.generateSecret();
    const otpauth = otplib.authenticator.keyuri(auth.currentUser.email, 'Grocery Inventory', secret);
    
    const qrContainer = document.getElementById("qr-container");
    qrContainer.style.display = "block";
    QRCode.toCanvas(qrContainer, otpauth, (error) => {
        if (error) console.error(error);
    });
    
    const token = prompt("امسح الرمز أعلاه بتطبيق Google Authenticator ثم أدخل الرمز:");
    if (otplib.authenticator.check(token, secret)) {
        // احفظ الـ secret في Firestore
        await setDoc(doc(firestore, 'users', auth.currentUser.uid), {
            totpSecret: secret
        });
        showNotification("تم تفعيل Google Authenticator!", "success");
        qrContainer.style.display = "none";
    } else {
        showNotification("رمز خاطئ!", "error");
        qrContainer.style.display = "none";
    }
}

// إعداد MFA
async function setupMFA(phoneNumber) {
    const mfaUser = multiFactor(auth.currentUser);
    const multiFactorSession = await mfaUser.getSession();
    const phoneAuthProvider = new PhoneAuthProvider(auth);
    
    const verificationId = await phoneAuthProvider.verifyPhoneNumber(phoneNumber, window.recaptchaVerifier);
    
    const verificationCode = prompt("أدخل رمز التحقق المرسل إلى هاتفك:");
    const cred = PhoneAuthProvider.credential(verificationId, verificationCode);
    const multiFactorAssertion = PhoneMultiFactorGenerator.assertion(cred);
    
    await mfaUser.enroll(multiFactorAssertion, "الهاتف");
    showNotification("تم تفعيل المصادقة الثنائية!", "success");
}

// إضافة منتج جديد
document.getElementById("addBtn").addEventListener("click", function() {
    const name = document.getElementById("productName").value;
    const qty = document.getElementById("productQty").value;
    const productionDate = document.getElementById("productionDate").value;
    const date = document.getElementById("productDate").value;

    if(name === "" || qty === "" || productionDate === "" || date === "") {
        showNotification("الرجاء تعبئة جميع الحقول!", "error");
        return;
    }

    push(ref(db, 'products'), {
        name: name,
        qty: qty,
        productionDate: productionDate,
        date: date
    });

    // مسح الحقول
    document.getElementById("productName").value = "";
    document.getElementById("productQty").value = "";
    document.getElementById("productionDate").value = "";
    document.getElementById("productDate").value = "";

    showNotification("تم إضافة المنتج بنجاح!", "success");
});

// جلب البيانات وعرضها مع التنبيه اللوني
onValue(ref(db, 'products'), (snapshot) => {
    const tbody = document.getElementById("tableBody");
    tbody.innerHTML = "";

    snapshot.forEach((childSnapshot) => {
        const product = childSnapshot.val();
        const key = childSnapshot.key;
        
        const expDate = new Date(product.date);
        const prodDate = new Date(product.productionDate);
        const today = new Date();
        today.setHours(0,0,0,0);
        expDate.setHours(0,0,0,0);
        prodDate.setHours(0,0,0,0);

        const timeDiff = expDate.getTime() - today.getTime();
        const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));

        let rowClass = "";
        let statusText = "صالح";

        if (daysDiff < 0) {
            rowClass = "expired";
            statusText = "منتهي الصلاحية!";
        } else if (daysDiff <= 7) {
            rowClass = "expiring-soon";
            statusText = `ينتهي خلال ${daysDiff} يوم`;
        }

        const row = `<tr class="${rowClass}">
                        <td>${product.name}</td>
                        <td>${product.qty}</td>
                        <td>${product.productionDate}</td>
                        <td>${product.date}</td>
                        <td>${statusText}</td>
                        <td><button onclick="removeProduct('${key}')">إزالة</button></td>
                     </tr>`;
        
        tbody.innerHTML += row;
    });
});

// وظيفة إزالة المنتج
window.removeProduct = function(key) {
    remove(ref(db, 'products/' + key)).then(() => {
        showNotification("تم إزالة المنتج بنجاح!", "success");
    }).catch((error) => {
        showNotification("خطأ في إزالة المنتج: " + error.message, "error");
    });
};

// دالة عرض الإشعارات المبكرة (تُستخدم أيضاً لالتقاط أخطاء التحميل)
function showNotification(message, type) {
    // حاول العثور على العنصر، وإلا استخدم alert كنسخ احتياطي
    const notification = document.getElementById("notification");
    if (notification) {
        notification.textContent = message;
        notification.className = `notification ${type}`;
        notification.style.display = "block";
        setTimeout(() => { notification.style.display = "none"; }, 5000);
    } else {
        try { alert(message); } catch(e) { console.log(message); }
    }
}

// التقاط الأخطاء غير المعالجة وعرضها داخل الموقع
window.addEventListener('error', (event) => {
    console.error('Window error:', event.error || event.message);
    showNotification('حدث خطأ في الصفحة: ' + (event.error?.message || event.message), 'error');
});
window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled rejection:', event.reason);
    const msg = event.reason?.message || String(event.reason);
    showNotification('خطأ غير متوقع: ' + msg, 'error');
});


// وظيفة التحقق من TOTP
async function verifyTOTP() {
    const userDoc = await getDoc(doc(firestore, 'users', auth.currentUser.uid));
    if (userDoc.exists() && userDoc.data().totpSecret) {
        const token = prompt("أدخل رمز Google Authenticator:");
        if (!otplib.authenticator.check(token, userDoc.data().totpSecret)) {
            await signOut(auth);
            throw new Error("رمز TOTP خاطئ");
        }
    }
}