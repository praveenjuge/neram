import { setupConvexAuth } from "@convex-dev/auth/server"
import { setupEmailMagicLink } from "@convex-dev/auth/methods/email-magic-link/server"
import {
  setupEmailPassword,
  type EmailSenderOptions,
} from "@convex-dev/auth/methods/email-password/server"

import { components, internal } from "./_generated/api"
import { emailFrom, siteUrl } from "./email"

const core = setupConvexAuth({ component: components.auth })

export const { signOut, refreshSession, isAuthenticated } = core

// The methods expect the Resend component's `lib.sendEmail`; this mutation
// takes the same arguments and sends through Cloudflare instead, so the API
// key is unused.
const emailSender: EmailSenderOptions = {
  kind: "resend",
  sendEmail: internal.email.sendAuthEmail,
  apiKey: "cloudflare",
  from: emailFrom(),
}

const userCallbacks = {
  createUser: internal.users.createUser,
  onSignIn: internal.users.onSignIn,
}

export const {
  signUpWithEmailPassword,
  completeSignUpWithEmailPassword,
  signInWithEmailPassword,
  changePassword,
  startChangeEmail,
  completeChangeEmail,
  startPasswordRecovery,
  checkPasswordRecovery,
  completePasswordRecovery,
} = setupEmailPassword(core, {
  component: components.authEmail,
  passwordComponent: components.authPassword,
  emailSender,
  urls: {
    signUp: `${siteUrl()}/auth/verify`,
    changeEmail: `${siteUrl()}/auth/change-email`,
    recovery: `${siteUrl()}/auth/reset-password`,
  },
}).attachUserCallbacks(userCallbacks)

export const { sendEmailMagicLink, signInWithEmailMagicLink } =
  setupEmailMagicLink(core, {
    component: components.authEmail,
    emailSender,
    url: `${siteUrl()}/auth/magic-link`,
  }).attachUserCallbacks(userCallbacks)
