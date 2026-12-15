import { createRoot } from "react-dom/client";
import { Workbench } from "./Workbench.jsx";
import "./workbench.css";
import "../../QA Workbench/cloud.js";

createRoot(document.getElementById("root")).render(<Workbench />);
