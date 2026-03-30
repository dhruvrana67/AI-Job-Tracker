import { render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import App from "./App";

test("renders the main layout containers", () => {
  render(
    <BrowserRouter>
      <App />
    </BrowserRouter>
  );

  // This just checks that your app renders something
  expect(screen.getByText(/dashboard/i)).toBeInTheDocument();
});