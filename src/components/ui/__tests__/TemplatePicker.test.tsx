import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  TemplatePickerSelect,
  TemplateVariableInputs,
  buildTemplateVarDefaults,
  renderComposedTemplate,
  stripHtmlToText,
  type TemplateOption,
} from "../TemplatePicker";

const SAMPLE_TEMPLATES: TemplateOption[] = [
  {
    id: "tpl-piano-welcome",
    name: "PianoLingo — Welcome Email",
    subject: "Welcome to PianoLingo, {{first_name}}!",
    html_content: "<h1>Hello {{first_name}}</h1><p>Open {{dashboard_url}}</p>",
    text_content: "Hello {{first_name}}, open {{dashboard_url}}",
    domain_id: "dom-piano",
    domain_name: "pianolingo.online",
    category: "welcome",
    variables: [
      { key: "first_name", fallback: "there" },
      { key: "dashboard_url", fallback: "https://pianolingo.online" },
    ],
  },
  {
    id: "tpl-other",
    name: "General Newsletter",
    subject: "Monthly Digest",
    html_content: "<p>News for {{first_name}}</p>",
    domain_id: "dom-other",
    domain_name: "baobabstack.co.zw",
    category: "newsletter",
  },
];

describe("TemplatePicker helpers and components", () => {
  it("extracts variables and applies seeds over fallbacks", () => {
    const vars = buildTemplateVarDefaults(SAMPLE_TEMPLATES[0], { first_name: "Nyasha" });
    expect(vars).toEqual({
      first_name: "Nyasha",
      dashboard_url: "https://pianolingo.online",
    });
  });

  it("renders subject, escaped HTML, and text cleanly", () => {
    const out = renderComposedTemplate(
      {
        subject: SAMPLE_TEMPLATES[0].subject,
        html: SAMPLE_TEMPLATES[0].html_content,
        text: SAMPLE_TEMPLATES[0].text_content || "",
      },
      { first_name: "<b>Nyasha</b>", dashboard_url: "https://pianolingo.online/app" },
      SAMPLE_TEMPLATES[0].variables
    );
    expect(out.subject).toBe("Welcome to PianoLingo, <b>Nyasha</b>!");
    expect(out.html).toContain("&lt;b&gt;Nyasha&lt;/b&gt;");
    expect(out.text).toContain("https://pianolingo.online/app");
  });

  it("strips HTML cleanly into readable plain text", () => {
    const txt = stripHtmlToText("<h1>Welcome</h1><p>Hello&nbsp;world!<br/>Line 2</p>");
    expect(txt).toBe("Welcome\nHello world!\nLine 2");
  });

  it("groups matching domain templates first and fires onChange with full template object", () => {
    const onChange = jest.fn();
    render(
      <TemplatePickerSelect
        templates={SAMPLE_TEMPLATES}
        value=""
        onChange={onChange}
        preferredDomainName="pianolingo.online"
      />
    );

    const groups = document.querySelectorAll("optgroup");
    expect(groups).toHaveLength(2);
    expect(groups[0].getAttribute("label")).toMatch(/pianolingo\.online templates/i);
    expect(groups[1].getAttribute("label")).toMatch(/Other templates/i);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "tpl-piano-welcome" } });
    expect(onChange).toHaveBeenCalledWith("tpl-piano-welcome", SAMPLE_TEMPLATES[0]);
  });

  it("renders editable variable inputs and calls onChange on edit", () => {
    const onChange = jest.fn();
    render(
      <TemplateVariableInputs
        variables={{ first_name: "Nyasha" }}
        onChange={onChange}
        templateName="PianoLingo — Welcome Email"
      />
    );
    const input = screen.getByDisplayValue("Nyasha");
    fireEvent.change(input, { target: { value: "Tariro" } });
    expect(onChange).toHaveBeenCalledWith({ first_name: "Tariro" });
  });
});
