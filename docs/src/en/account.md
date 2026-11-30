# Account and sign-in

## Sign up

1. Open the **Sign up** page (the "Create an account" link on the sign-in page).
2. Enter **Email** and **Password**. The server rejects a password that is too weak ("The password is too weak. Please use a stronger one.") and an address that is already registered.
3. Press **Sign up**.

![Sign up](../images/en/register.png){ width=420 loading=lazy }

## Email verification

Right after signing up, the **Email verification** page opens: an **8-character code** (uppercase Latin letters and digits) has been sent to your address. Enter it in the **Verification code** field — the case is corrected automatically — and confirm. You are then taken to the sign-in page.

No code? Press **Send the code again**; it can be resent once every 60 seconds ("Send the code again (N s)").

![Email verification](../images/en/verify-email.png){ width=420 loading=lazy }

## Sign in

Enter your email and password and press **Sign in**. If the email is not verified yet, "The email address is not verified." appears — confirm it with the code from the message. After several failed attempts in a row you see "Too many attempts. Try again in N s." — wait for the given time.

![Sign in](../images/en/login.png){ width=420 loading=lazy }

If the session ends while you work (for example after a long network outage), the app shows "Your session has ended. Sign in again to continue." The panel open in the editor is **not lost**: after signing in you return to it and can save your changes.

## Two-factor authentication (2FA)

When 2FA is enabled, the **Two-factor authentication** page opens after the password: enter the 8-character code sent by email. There are **Send the code again** and **Back to sign in**. A wrong or expired code gives "The code is incorrect or expired."

![Two-factor code](../images/en/two-factor.png){ width=420 loading=lazy }

## The Account page

Open it with the **Account** link in the panel list. It shows your email and the 2FA state ("enabled" / "disabled"). To change it, enter **Password to confirm** and press **Enable 2FA** or **Disable 2FA**; on success "Changes saved." appears.

![Account](../images/en/account.png){ width=520 loading=lazy }

## Sign out

**Sign out** on the Account page ends the session on the server. If the editor has unsaved changes, the app warns: "The panel has unsaved changes that will be lost. Sign out?"

!!! tip "Security"
    The access token lives only in the memory of the tab, and the refresh token in a protected cookie that page scripts cannot read. Nothing is kept in `localStorage`. With several tabs open, they coordinate the session refresh themselves.
