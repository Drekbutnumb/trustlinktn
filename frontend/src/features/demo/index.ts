/**
 * Dev-only demo tools: the draggable demo box (last SMS code of a number, "Recommencer",
 * sign in as a demo persona). It renders nothing unless the backend serves the demo tools
 * (`APP_ENV=dev` + `DEMO_TOOLS`: `GET /dev/personas` answers 200).
 */
export { DemoBox, type DemoBoxProps } from "./components/DemoBox";
