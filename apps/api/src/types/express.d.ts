declare module 'express-session' {
  interface SessionData {
    userId?: string;
    slackState?: string;
  }
}
export {};
