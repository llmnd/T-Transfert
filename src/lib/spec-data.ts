import requirementData from "../../spec/requirements/requirements.json";
import moduleData from "../../spec/requirements/modules.json";
import diagramData from "../../spec/diagrams/manifest.json";
import modelData from "../../spec/data/model.json";
import securityData from "../../spec/security/controls.json";
import roleData from "../../spec/data/roles.json";
import glossaryData from "../../spec/glossary.json";
import questionData from "../../spec/open-questions.json";
import type { DiagramMetadata, Requirement } from "@/lib/types";

export const requirements = requirementData as Requirement[];
export const modules = moduleData;
export const diagrams = diagramData as DiagramMetadata[];
export const dataModel = modelData;
export const securityControls = securityData;
export const roleMatrix = roleData;
export const glossary = glossaryData;
export const openQuestions = questionData;
