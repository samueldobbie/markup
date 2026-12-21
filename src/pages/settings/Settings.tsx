import { TextInput, SimpleGrid, Group, Title, Button, Container, Text, Code, Divider, Modal, List } from "@mantine/core"
import { useForm } from "@mantine/form"
import { useEffect, useState } from "react"
import { apiFetch } from "utils/Api"
import { moveToPage } from "utils/Location"
import notify from "utils/Notifications"
import { Path } from "utils/Path"
import { supabase } from "utils/Supabase"

interface SettingsForm {
  email: string
  password: string
  passwordConf: string
}

function Settings() {
  const [email, setEmail] = useState("")

  const form = useForm({
    initialValues: {
      email: "",
      password: "",
      passwordConf: "",
    },
    validate: {
      email: (value) => (value.length === 0 || /^\S+@\S+$/.test(value) ? null : "Invalid email"),
      password: (value) => ((value.length === 0 || value.length > 6) ? null : "Must be longer than 6 characters"),
      passwordConf: (value) => ((value.length === 0 || value.length > 6) ? null : "Must be longer than 6 characters"),
    },
  })

  const handleSubmit = async (values: SettingsForm) => {
    if (values.password !== values.passwordConf) {
      form.setErrors({
        password: "Passwords do not match",
        passwordConf: "Passwords do not match",
      })

      return
    }

    if (values.email.length === 0 && values.password.length === 0) {
      form.setErrors({
        email: "Must change at least one field",
        password: "Must change at least one field",
        passwordConf: "Must change at least one field",
      })

      return
    }

    let hasError = false

    if (values.email.length > 0) {
      const { error } = await supabase.auth.updateUser({
        email: values.email,
      })

      if (error) {
        form.setErrors({ email: error.message })
        hasError = true
      } else {
        notify.success("Please check your email to verify your new email address")
      }
    }

    if (values.password.length > 0) {
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      })

      if (error) {
        form.setErrors({
          password: error.message,
          passwordConf: error.message,
        })

        hasError = true
      } else {
        notify.success("Password updated")
      }
    }

    if (!hasError) {
      form.reset()
    }
  }

  useEffect(() => {
    const func = async () => {
      const user = await supabase.auth.getUser()

      if (user) {
        setEmail(user.data.user?.email ?? "")
      }
    }

    func()
  }, [])

  return (
    <Container size="sm">
      <Title
        order={2}
        size="h1"
        fw={900}
      >
        Settings
      </Title>

      <Text mt="xl" c="dimmed">
        Your current email is <Code display="inline" p={5}>{email}</Code>
      </Text>

      <form onSubmit={form.onSubmit(handleSubmit)}>
        <TextInput
          label="New email"
          placeholder="Email"
          description="Leave blank to keep current email. You will need to verify your new email before you can use it to sign in."
          type="email"
          mt="xl"
          {...form.getInputProps("email")}
        />

        <SimpleGrid cols={{ base: 1, sm: 2 }} mt="md">
          <TextInput
            label="New password"
            placeholder="Password"
            description="Leave blank to keep current password."
            type="password"
            {...form.getInputProps("password")}
          />

          <TextInput
            label="Confirm new password"
            placeholder="Password"
            description="Leave blank to keep current password."
            type="password"
            {...form.getInputProps("passwordConf")}
          />
        </SimpleGrid>

        <Group mt="xl">
          <Button type="submit" size="md">
            Save changes
          </Button>
        </Group>
      </form>

      <Divider my={40} />

      <DeleteAccount email={email} />
    </Container>
  )
}

interface AccountSummary {
  ownedWorkspaces: number
  sharedWorkspaces: number
  ownedOntologies: number
}

function countOf(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`
}

function DeleteAccount({ email }: { email: string }) {
  const [opened, setOpened] = useState(false)
  const [summary, setSummary] = useState<AccountSummary>()
  const [confirmation, setConfirmation] = useState("")
  const [deleting, setDeleting] = useState(false)

  const confirmed = email !== "" && confirmation.trim().toLowerCase() === email.toLowerCase()

  const consequences = summary
    ? [
      ...(summary.ownedWorkspaces > 0 ? [
        `Delete the ${countOf(summary.ownedWorkspaces, "workspace", "workspaces")} you own, with all documents, configs, guidelines and annotations, for you and every collaborator`,
      ] : []),
      ...(summary.ownedOntologies > 0 ? [
        `Delete the ${countOf(summary.ownedOntologies, "ontology", "ontologies")} you uploaded, including from any workspace that links ${summary.ownedOntologies === 1 ? "it" : "them"}`,
      ] : []),
      ...(summary.sharedWorkspaces > 0 ? [
        `Remove you from the ${countOf(summary.sharedWorkspaces, "workspace", "workspaces")} shared with you. Annotations you made there are kept, but are no longer linked to you`,
      ] : []),
    ]
    : [
      "Delete the workspaces you own, with all documents, configs, guidelines and annotations, for you and every collaborator",
      "Delete the ontologies you uploaded, including from any workspace that links them",
      "Remove you from the workspaces shared with you. Annotations you made there are kept, but are no longer linked to you",
    ]

  const open = () => {
    setConfirmation("")
    setSummary(undefined)
    setOpened(true)

    apiFetch<AccountSummary>("/api/account")
      .then(setSummary)
      .catch((e) => notify.error("Failed to load what will be deleted.", e))
  }

  const close = () => {
    if (!deleting) {
      setOpened(false)
    }
  }

  const deleteAccount = async () => {
    if (!confirmed || deleting) {
      return
    }

    setDeleting(true)

    try {
      await apiFetch("/api/account", { method: "DELETE" })
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Failed to delete account.", e instanceof Error ? e : undefined)
      setDeleting(false)
      return
    }

    // The account no longer exists, so only this browser's session is left to clear.
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined)
    moveToPage(Path.Home)
  }

  return (
    <>
      <Title order={3}>
        Delete account
      </Title>

      <Text mt="xs" c="dimmed">
        Permanently delete your account along with the workspaces and ontologies you own.
      </Text>

      <Button mt="md" color="red" variant="light" onClick={open}>
        Delete account
      </Button>

      <Modal
        opened={opened}
        onClose={close}
        title="Are you sure you want to delete your account?"
        centered
      >
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void deleteAccount()
          }}
        >
          <Text size="sm" c="dimmed">
            This cannot be undone. {consequences.length > 0
              ? "Deleting your account will also:"
              : summary && "You have no workspaces or ontologies, so only your account will be deleted."}
          </Text>

          {consequences.length > 0 && (
            <List size="sm" c="dimmed" mt="xs" spacing={4}>
              {consequences.map((consequence) => (
                <List.Item key={consequence}>
                  {consequence}
                </List.Item>
              ))}
            </List>
          )}

          <TextInput
            mt="md"
            label={<>Type <b>{email}</b> to confirm</>}
            placeholder="Your email"
            autoComplete="off"
            data-autofocus
            value={confirmation}
            disabled={deleting}
            onChange={(event) => setConfirmation(event.currentTarget.value)}
          />

          <Group justify="flex-end" mt="lg">
            <Button variant="default" onClick={close} disabled={deleting}>
              Cancel
            </Button>

            <Button type="submit" color="red" disabled={!confirmed} loading={deleting}>
              Delete account
            </Button>
          </Group>
        </form>
      </Modal>
    </>
  )
}

export default Settings
