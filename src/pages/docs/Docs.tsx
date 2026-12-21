import classes from "./Docs.module.css"
import clsx from "clsx"
import { useEffect, useState, type ReactNode } from "react"
import { Box, Text, Group, Container, Grid, Card, Collapse, Alert, Button, Code } from "@mantine/core"
import { IconAlertCircle, IconArrowLeft, IconArrowRight, IconBook2, IconFilePlus, IconUsers, IconX } from "@tabler/icons-react"
import { Path } from "utils/Path"
import { toKebabCase } from "utils/Text"

const LINK_HEIGHT = 38
const INDICATOR_SIZE = 10
const INDICATOR_OFFSET = (LINK_HEIGHT - INDICATOR_SIZE) / 2
const DOCUMENTATION = [
  {
    label: "What is Markup?",
    content: <WhatIsMarkup />,
    order: 1,
  },
  {
    label: "Core concepts",
    content: <CoreConcepts />,
    order: 1,
  },
  {
    label: "Basic usage",
    content: <BasicUsage />,
    order: 1,
  },
  {
    label: "Create a workspace",
    content: <CreateWorkspace />,
    order: 2,
  },
  {
    label: "Setup a config",
    content: <SetupConfig />,
    order: 2,
  },
  {
    label: "Upload documents",
    content: <UploadDocuments />,
    order: 2,
  },
  {
    label: "Add an annotation",
    content: <AddAnnotation />,
    order: 2,
  },
  {
    label: "Additional features",
    content: <AdditionalFeatures />,
    order: 1,
  },
  {
    label: "AI-assisted annotation",
    content: <AssistedAnnotation />,
    order: 2,
  },
  {
    label: "Upload existing annotations",
    content: <UploadExistingAnnotations />,
    order: 2,
  },
  {
    label: "Set annotation guidelines",
    content: <SetAnnotationGuidelines />,
    order: 2,
  },
  {
    label: "Keep notes on a document",
    content: <KeepDocumentNotes />,
    order: 2,
  },
  {
    label: "Add an ontology",
    content: <AddOntology />,
    order: 2,
  },
  {
    label: "Search documents",
    content: <SearchDocuments />,
    order: 2,
  },
  {
    label: "Export annotations",
    content: <ExportAnnotations />,
    order: 2,
  },
  {
    label: "Collaborate",
    content: <Collaborate />,
    order: 2,
  },
  {
    label: "Measure annotator agreement",
    content: <AnnotatorAgreement />,
    order: 2,
  },
].map((item) => ({
  ...item,
  link: `#${toKebabCase(item.label)}`,
}))

function Docs() {
  const [active, setActive] = useState(0)

  useEffect(() => {
    const hash = window.location.hash
    const index = DOCUMENTATION.findIndex((item) => item.link === hash)

    if (index !== -1) {
      setActive(index)
    }
  }, [])

  return (
    <Container>
      <Grid>
        <Grid.Col span={3}>
          <TableOfContents
            active={active}
            setActive={setActive}
          />
        </Grid.Col>

        <Grid.Col span={9}>
          <Content
            active={active}
            setActive={setActive}
          />
        </Grid.Col>
      </Grid>
    </Container>
  )
}

function TableOfContents({ active, setActive }: any) {
  

  const items = DOCUMENTATION.map((item, index) => (
    <Box<"a">
      component="a"
      href={item.link}
      onClick={(event) => {
        event.preventDefault()
        setActive(index)
      }}
      key={item.label}
      className={clsx(classes.link, { [classes.linkActive]: active === index })}
      style={{ paddingLeft: `calc(${item.order} * var(--mantine-spacing-md))` }}
    >
      {item.label}
    </Box>
  ))

  return (
    <div>
      <Group mb="md">
        <IconBook2 size={16} />

        <Text fw={700}>
          Docs
        </Text>
      </Group>

      <div className={classes.links}>
        <div
          className={classes.indicator}
          style={{ transform: `translateY(${active * LINK_HEIGHT + INDICATOR_OFFSET}px)` }}
        />

        {items}
      </div>
    </div>
  )
}

function Content({ active, setActive }: any) {
  return (
    <div className={classes.article}>
      {DOCUMENTATION[active].content}

      <Group justify="space-between" mt={40} mb={40}>
        {active > 0 ? (
          <Button
            variant="subtle"
            onClick={() => setActive((active - 1) % DOCUMENTATION.length)}
          >
            <IconArrowLeft size={20} /> {DOCUMENTATION[(active + - 1) % DOCUMENTATION.length].label}
          </Button>
        ) : (
          <Button
            variant="subtle"
            disabled
          >
            <IconArrowLeft size={20} /> Previous
          </Button>
        )}

        {active < DOCUMENTATION.length - 1 ? (
          <Button
            variant="subtle"
            onClick={() => setActive((active + 1) % DOCUMENTATION.length)}
          >
            {DOCUMENTATION[(active + 1) % DOCUMENTATION.length].label} <IconArrowRight size={20} />
          </Button>
        ) : (
          <Button
            variant="subtle"
            disabled
          >
            Next <IconArrowRight size={20} />
          </Button>
        )}
      </Group>
    </div>
  )
}

function ConceptCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card mb={20} mt={20} className={classes.card}>
      <div className={classes.cardTitle}>{title}</div>
      <div className={classes.cardBody}>{children}</div>
    </Card>
  )
}

function WhatIsMarkup() {
  return (
    (
      <>
        <h2>What is Markup?</h2>

        <Text>
          Markup is an online annotation tool that can be used to
          transform unstructured documents into structured formats
          for NLP and ML tasks, such as named-entity recognition.
          Markup learns as you annotate to predict and suggest complex
          annotations, and also provides integrated access to common
          and custom ontologies for concept mapping.
        </Text>

        <br />

        <Text>
          Markup uses AI to predict and suggest entities and attributes
          to speed up the annotation process and reduce the amount of manual
          input required.
        </Text>
      </>
    )
  )
}

function CoreConcepts() {
  const [open, setOpen] = useState(false)

  const attributes = [
    {
      name: "CEO",
      value: "Tim Cook",
    },
    {
      name: "Founded",
      value: "1976",
    },
    {
      name: "Headquarters",
      value: "Cupertino, California",
    }
  ]

  return (
    (
      <>
        <h2>Core concepts</h2>

        <Text>
          Markup is built around a few core concepts that are important to understand:
        </Text>

        <ConceptCard title="Workspaces">
          Workspaces are the basic unit of organization in Markup. A workspace
          contains a set of documents, annotations, guidelines, and configurations
          that can be shared with other users.
        </ConceptCard>

        <ConceptCard title="Documents">
          A document can be any text-based file that you want to annotate (e.g. .txt, .pdf, .docx files).
        </ConceptCard>

        <Card mb={20} mt={20} className={classes.card}>
          <div className={classes.cardTitle}>Annotations</div>

          <div className={classes.cardBody} style={{ marginBottom: 16 }}>
            An annotation is a subset of a document that has been annotated with
            an entity, and any number of attributes. Here's an example of an annotation that has
            a <b>Company</b> entity and some attributes. Try clicking on the card to view the attributes!
          </div>

          <Card
            radius={2}
            p="sm"
            style={{
              backgroundColor: "#85f1e5",
              color: "#333333",
              cursor: "pointer",
              width: 250,
            }}
            onClick={() => setOpen(!open)}
          >
            <Grid>
              <Grid.Col span={2}>
                <IconX
                  size={16}
                  onClick={(e) => {
                    e.stopPropagation()
                    alert("Ouch! Don't delete me!")
                  }}
                />
              </Grid.Col>

              <Grid.Col span={10} style={{ userSelect: "none" }}>
                <Text>
                  Apple Inc.
                </Text>

                <Text c="dimmed" fz={12} style={{ cursor: "pointer" }}>
                  {attributes.length} attributes
                </Text>
              </Grid.Col>
            </Grid>

            <Collapse in={open} mt={10}>
              {attributes.map((attribute, index) => (
                <Text fz={12} key={index}>
                  {attribute.name}

                  <Text c="dimmed">
                    {attribute.value}
                  </Text>
                </Text>
              ))}
            </Collapse>
          </Card>
        </Card>

        <ConceptCard title="Entities">
          Entities represent the key concepts you aim to identify within documents,
          usually taking the form of nouns (e.g. <b>Company</b>, <b>Person</b>, <b>Location</b>).
        </ConceptCard>

        <ConceptCard title="Attributes">
          Attributes are more detailed bits of information about an entity (e.g. a <b>Street Address</b> attribute for a <b>Location</b> entity).
        </ConceptCard>

        <ConceptCard title="Config">
          Each workspace has a config that defines the entities and attributes that
          can be used whilst annotating documents.
        </ConceptCard>

        <ConceptCard title="Ontologies">
          Ontologies, or terminologies, consist of concept-to-code mappings (e.g. a medical ontology may link <b>Flu</b> to the code <b>C0004096</b>).
          Markup offers built-in access to common ontologies (e.g. UMLS), and allows you to upload your own custom ontologies.
        </ConceptCard>
      </>
    )
  )
}

function BasicUsage() {
  return (
    <Text>
      <h2>Basic Usage</h2>

      <Alert icon={<IconAlertCircle size={16} />} title="Account required">
        <Group>
          <Text>
            This guide assumes you already have a Markup account. <span
              onClick={() => window.open(Path.SignUp, "_blank")}
              style={{
                color: "light-dark(#6F72E9, #AAACF2)",
                cursor: "pointer",
                fontWeight: "500",
              }}
            >
              Need to create one?
            </span>
          </Text>
        </Group>
      </Alert>

      <br />

      <Text>
        To setup a basic annotation session, you need to:

        <ol>
          <li>Create a workspace</li>
          <li>Setup a config</li>
          <li>Upload documents</li>
          <li>Add your annotations 🥳</li>
        </ol>
      </Text>

      Ready? Let's get started!
    </Text>
  )
}

function CreateWorkspace() {
  return (
    <Text>
      <h2>Create a workspace</h2>

      <Text>
        To create a workspace:

        <ol>
          <li>Open your dashboard</li>
          <li>Click on <b>Create workspace</b></li>
          <li>Enter a name and (optionally) a description of the workspace</li>
        </ol>
      </Text>
    </Text>
  )
}

function SetupConfig() {
  return (
    <Text>
      <h2>Setup a config</h2>

      <Alert icon={<IconAlertCircle size={16} />} title="Don't have a config?">
        <Group>
          <Text>
            If you don't have a config, you can create one on the workspace setup
            page by clicking <b>Create config</b> and following the instructions.
          </Text>
        </Group>
      </Alert>

      <br />

      <Text>
        To add an existing config:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Add config</b></li>
          <li>Upload your config</li>
        </ol>
      </Text>

      <Text>
        After creating or uploading a config, you can make changes by clicking <b>Edit config</b>.
      </Text>

      <br />

      <Text>
        Under the hood, configs are JSON files in the following format:
      </Text>

      <br />

      <Code block>
{`{
  "entities": [
    {
      "name": "Company",
      "attributes": [
        {
          "name": "Name",
          "values": [
            "Apple",
            "Google",
            "Microsoft"
          ],
          "allowCustomValues": true
        },
        {
          "name": "Location",
          "values": [
            "California",
            "New York",
            "Washington"
          ],
          "allowCustomValues": false
        }
      ]
    }
  ],
  "globalAttributes": [
    {
      "name": "Date",
      "values": [],
      "allowCustomValues": true
    }
  ]
}`}
      </Code>
    </Text>
  )
}

function UploadDocuments() {
  return (
    <Text>
      <h2>Upload documents</h2>

      <Alert icon={<IconAlertCircle size={16} />} title="File format" c="orange">
        <Group>
          <Text>
            Markup currently only supports plain text (.txt) files. We're working on adding support for
            other file formats (e.g. .pdf, .docx).
          </Text>
        </Group>
      </Alert>

      <br />

      <Text>
        To upload documents:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Add documents</b></li>
          <li>Select one or more documents</li>
        </ol>
      </Text>
    </Text>
  )
}

function AddAnnotation() {
  return (
    <Text>
      <h2>Add an annotation</h2>

      <Text>
        To add an annotation to a document:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Annotate</b></li>
          <li>Highlight the span of text you want to annotate within the document</li>
          <li>Select the entity you want to annotate the span of text with</li>
          <li>Optionally, select the attributes you want to annotate the span of text with</li>
          <li>Click <b>Add annotation</b></li>
        </ol>
      </Text>
    </Text>
  )
}

function AdditionalFeatures() {
  return (
    <Text>
      <h2>Additional features</h2>

      <Text>
        There are numerous additional features that Markup offers to make your annotation experience
        as seamless as possible, including AI-assisted annotation, the
        ability to add collaborators and define annotation guidelines for each workspace, and more.
      </Text>
    </Text>
  )
}

function AssistedAnnotation() {
  return (
    <Text>
      <h2>AI-assisted annotation</h2>

      <Text>
        Configure AI from the workspace setup page to enable suggestions. Pick Claude or OpenAI
        from the dropdowns, or choose Custom for a local or OpenAI-compatible server.

        Each time you highlight a span of text during an annotation session, Markup will
        automatically suggest the most relevant entity and attributes for that span.

        Clicking on a suggested entity or attribute will automatically add it to your annotation,
        although you will always have the option to change it or add additional values.

        The Suggested tab can also propose annotations for the whole document. Review a suggestion
        to load it into the annotation form, edit it if needed, then add it. Dismiss a suggestion
        if it is not useful.

      </Text>
    </Text>
  )
}

function UploadExistingAnnotations() {
  return (
    <Text>
      <h2>Upload existing annotations</h2>

      <Text>
        To upload existing annotations for a single document:

        <ol>
          <li>Open your workspace</li>
          <li>Click the annotation icon (<IconFilePlus size={16} color="#acf2fa" />) next to the target document</li>
          <li>Upload your annotations</li>
        </ol>
      </Text>

      <Text>
        To upload existing annotations for multiple documents:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Upload annotations</b></li>
          <li>Upload your annotations</li>
        </ol>

        The name of each annotation file must match the name of the corresponding document file, other than the file extension.
        For example, if you have a document named <b>document1.txt</b>, the corresponding annotation file must be
        named <b>document1.json</b> in order for Markup to match the two files.
      </Text>

      <br />

      <Text>
        Annotations must be JSON files in the following format:

        <br />
        <br />

        <Code block>
{`[
  {
    "entity": "Patient",
    "start_index": 353,
    "end_index": 387,
    "text": "temporal lobe onset focal seizures",
    "attributes": {
      "Date": "2021-01-01"
    }
  }
]`}
        </Code>
      </Text>
    </Text>
  )
}

function SetAnnotationGuidelines() {
  return (
    <Text>
      <h2>Set annotation guidelines</h2>

      <Text>
        To set annotation guidelines:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Add guidelines</b></li>
          <li>Upload your guidelines</li>
        </ol>
      </Text>

      Currently, guidelines must be plain text (.txt) files.
    </Text>
  )
}

function KeepDocumentNotes() {
  return (
    <Text>
      <h2>Keep notes on a document</h2>

      <Text>
        Each document has a notes area for anything you want to flag or come back to:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Annotate</b></li>
          <li>Click on <b>Notes</b> below the document</li>
          <li>Type your notes</li>
        </ol>
      </Text>

      Notes are saved as you type, and are kept separately for each document. Only you can see
      your notes, including in workspaces you share with collaborators.
    </Text>
  )
}


function AddOntology() {
  return (
    <Text>
      <h2>Add ontology</h2>

      <Text>
        To add an ontology:

        <ol>
          <li>Open your dashboard</li>
          <li>Click <b>Add ontology</b></li>
          <li>Give your ontology a name and (optionally) a description</li>
          <li>Upload concept mappings</li>
        </ol>

        Concept mappings must be in the <b>JSON</b> format, and be structured as follows:

        <br />
        <br />

        <Code block>
{`[
  {
    "code": "1",
    "name": "flu"
  },
  {
    "code": "2",
    "name": "paracetamol"
  }
]`}
        </Code>
      </Text>
    </Text>
  )
}

function SearchDocuments() {
  return (
    <Text>
      <h2>Search documents</h2>

      <Text>
        During an annotation session, click <b>Search documents</b> to find files
        in the workspace. Type a keyword to search document names and content.
      </Text>

      <Text mt={10}>
        If the workspace has an AI model configured, you can also search by
        concept — for example, <i>female patients on metformin</i>. Markup
        retrieves likely matches, then uses the workspace model to keep only
        documents that satisfy the query.
      </Text>

      <Text mt={10}>
        If no model is configured, search falls back to keyword matching.
        Configure AI from workspace settings to enable conceptual search.
      </Text>

      <h3>Filter by annotations</h3>

      <Text>
        Switch the search to <b>Filter by annotations</b> to find documents by the
        annotations already made in the workspace. This does not use the AI
        model.
      </Text>

      <Text mt={10}>
        Each rule picks an entity (or <i>Any entity</i>), optionally text the
        annotation must contain, and any number of attribute conditions such
        as <i>Dose ≥ 500</i> or <i>Status is any of active, history</i>. All
        parts of a rule must hold for the same annotation. Add more rules to
        require several annotations, or set a rule to <i>Has no annotation</i>{" "}
        to exclude documents. Comparisons like ≥ are numeric when the value is
        a number and alphabetical otherwise.
      </Text>

      <Text mt={10}>
        For queries the builder cannot express, such as <Code>$or</Code> or{" "}
        <Code>$regex</Code>, click <b>Edit as JSON</b>. Each annotation is
        matched as an object with <Code>entity</Code>, <Code>text</Code> and{" "}
        <Code>attributes.&lt;name&gt;</Code> fields.
      </Text>

      <Text mt={10}>
        A plain value matches exactly. Numbers compare numerically even though
        attribute values are stored as text. Supported operators
        are <Code>$eq</Code>, <Code>$ne</Code>, <Code>$in</Code>, <Code>$nin</Code>,{" "}
        <Code>$gt</Code>, <Code>$gte</Code>, <Code>$lt</Code>, <Code>$lte</Code>,{" "}
        <Code>$exists</Code>, <Code>$contains</Code> (case-insensitive),{" "}
        <Code>$regex</Code>, and <Code>$and</Code>, <Code>$or</Code>, <Code>$not</Code> to
        combine conditions on the same annotation.
      </Text>

      <Text mt={10}>
        Use an array to require documents to contain a match for every filter,
        and <Code>$all</Code> / <Code>$none</Code> to exclude documents.
      </Text>

      <Code block mt={10}>
{`// Medications with a dose of at least 500
{"entity": "Medication", "attributes.Dose": {"$gte": 500}}

// Active conditions mentioning diabetes
{"entity": "Condition", "attributes.Status": "active", "text": {"$contains": "diabetes"}}

// Documents with both a medication and a severe condition
[{"entity": "Medication"}, {"entity": "Condition", "attributes.Severity": "severe"}]

// Documents with a condition but no medication
{"$all": [{"entity": "Condition"}], "$none": [{"entity": "Medication"}]}`}
      </Code>
    </Text>
  )
}

function ExportAnnotations() {
  return (
    <Text>
      <h2>Export annotations</h2>

      <Text>
        To export annotations for your workspace:

        <ol>
          <li>Open your workspace</li>
          <li>Click on <b>Annotate</b></li>
          <li>Click <b>Export</b></li>
        </ol>

        Annotations will be exported as .zip file containing a .json file for each document
        in your workspace.
      </Text>
    </Text>
  )
}

function Collaborate() {
  return (
    <Text>
      <h2>Collaborate</h2>

      <Alert icon={<IconAlertCircle size={16} />} title="Existing Users" c="orange">
        <Group>
          <Text>
            The collaborator email you share your workspace with must already be registered
            to an existing Markup account.
          </Text>
        </Group>
      </Alert>

      <br />

      <Text>
        To add collaborators:

        <ol>
          <li>Visit your dashboard</li>
          <li>Click on the collaborator icon (<IconUsers size={16} color="#acf2fa" />) next to the desired workspace</li>
          <li>Enter the email address of each collaborator</li>
          <li>Choose their role and click Invite</li>
        </ol>
      </Text>

      <Text>
        Each collaborator has one of two roles:

        <ul>
          <li>
            <b>Editor</b> - full edit access. Editors can annotate and change the workspace's
            name, documents, config, guidelines and linked ontologies.
          </li>
          <li>
            <b>Annotator</b> - can annotate documents and see the workspace setup, but cannot change it.
          </li>
        </ul>

        You can change a collaborator's role, or remove them, from the same collaborator
        icon at any time.
      </Text>
    </Text>
  )
}

function AnnotatorAgreement() {
  return (
    <Text>
      <h2>Measure annotator agreement</h2>

      <Text>
        Inter-annotator agreement shows how consistently your collaborators annotate the same documents.
        Markup records who created each annotation, and compares annotators on every document that
        two or more of them have annotated.

        <ol>
          <li>Add collaborators to your workspace</li>
          <li>Have each annotator annotate the same documents</li>
          <li>Open your workspace and click <b>Agreement</b></li>
        </ol>
      </Text>

      <ConceptCard title="Exact F1">
        The share of annotations where both annotators chose the same entity and exactly the same span
        of text. This is the standard measure for span annotation, and the strictest.
      </ConceptCard>

      <ConceptCard title="Relaxed F1">
        The same as exact F1, but spans only need to overlap. A large gap between exact and relaxed F1
        means annotators agree on what to annotate but not on where it starts and ends.
      </ConceptCard>

      <ConceptCard title="Cohen's kappa">
        Agreement between two annotators on the entity of each word, corrected for the agreement they
        would reach by chance. Words neither annotator marked count as agreement on no entity.
      </ConceptCard>

      <ConceptCard title="Krippendorff's alpha">
        A single chance-corrected score across all annotators, measured per word. It copes with
        documents that only some annotators have covered. Above 0.8 is generally considered reliable.
      </ConceptCard>

      <Text>
        Select a document on the agreement page to compare two annotators side by side. Disagreements
        are underlined and listed as a missing annotation, a different entity, a different span, or
        different attributes.
      </Text>

      <br />

      <Alert icon={<IconAlertCircle size={16} />} title="Annotate independently" c="orange">
        <Text>
          By default, collaborators see each other's annotations while annotating. The workspace owner
          can turn on <b>Blind annotation</b> on the agreement page so that each annotator only sees
          their own annotations, and only the owner can compare them. A document only counts for an
          annotator once they have added at least one annotation to it.
        </Text>
      </Alert>
    </Text>
  )
}

export default Docs
