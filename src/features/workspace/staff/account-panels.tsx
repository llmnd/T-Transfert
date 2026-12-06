"use client";

import type { CountryCode, WorkspaceUser } from "@/features/workspace/core";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Search, X } from "lucide-react";
import styles from "@/features/workspace/styles";

export type ProfileUpdate = {
  full_name: string;
};

export type AdminAccountUpdate = {
  full_name: string;
  phone: string;
  address?: string;
  country_code?: CountryCode;
  city?: string;
  password?: string;
};

export function AccountProfileDialog({
  isOpen,
  onChangePassword,
  onClose,
  onSaveProfile,
  user,
}: {
  isOpen: boolean;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onClose: () => void;
  onSaveProfile: (profile: ProfileUpdate) => Promise<WorkspaceUser>;
  user: WorkspaceUser;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [profileDraft, setProfileDraft] = useState({
    sourceName: user.full_name,
    value: user.full_name,
  });
  const fullName =
    profileDraft.sourceName === user.full_name ? profileDraft.value : user.full_name;
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmedPassword, setConfirmedPassword] = useState("");
  const [profileError, setProfileError] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setProfileError("");
    setProfileNotice("");
    try {
      const updatedUser = await onSaveProfile({ full_name: fullName.trim() });
      setProfileDraft({
        sourceName: updatedUser.full_name,
        value: updatedUser.full_name,
      });
      setProfileNotice("Votre nom a été mis à jour.");
    } catch (error: unknown) {
      setProfileError(
        error instanceof Error ? error.message : "La mise à jour du profil a échoué.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordNotice("");
    if (newPassword !== confirmedPassword) {
      setPasswordError("La confirmation ne correspond pas au nouveau mot de passe.");
      return;
    }

    setSubmitting(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmedPassword("");
      setPasswordNotice("Votre mot de passe a été modifié.");
    } catch (error: unknown) {
      setPasswordError(
        error instanceof Error ? error.message : "Le changement de mot de passe a échoué.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      aria-labelledby="account-profile-title"
      className={styles.cashSessionDialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onClose={onClose}
      ref={dialogRef}
    >
      <div className={styles.cashSessionDialogContent}>
        <header className={styles.cashSessionDialogHeader}>
          <div>
            <p>Compte sécurisé</p>
            <h2 id="account-profile-title">Mon profil</h2>
            <span>{user.role === "client" ? "Compte client" : user.role}</span>
          </div>
          <button
            aria-label="Fermer mon profil"
            className={styles.cashSessionDialogClose}
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </header>

        <section className={styles.cashSessionDialogSection}>
          <h3>Informations du compte</h3>
          <form className={styles.form} onSubmit={(event) => void submitProfile(event)}>
            <label>
              Nom complet
              <input
                autoComplete="name"
                maxLength={200}
                minLength={2}
                onChange={(event) =>
                  setProfileDraft({
                    sourceName: user.full_name,
                    value: event.target.value,
                  })
                }
                required
                value={fullName}
              />
            </label>
            <label>
              Téléphone de connexion
              <input autoComplete="tel" readOnly value={user.phone} />
              <small className={styles.phoneHint}>
                Pour protéger votre compte, seul un administrateur peut modifier ce numéro
                après vérification.
              </small>
            </label>
            {profileError ? (
              <p className={styles.alert} role="alert">
                {profileError}
              </p>
            ) : null}
            {profileNotice ? (
              <p className={styles.success} role="status">
                {profileNotice}
              </p>
            ) : null}
            <button className={styles.primaryButton} disabled={submitting} type="submit">
              Enregistrer le nom
            </button>
          </form>
        </section>

        <section className={styles.cashSessionDialogSection}>
          <h3>Changer le mot de passe</h3>
          <form className={styles.form} onSubmit={(event) => void submitPassword(event)}>
            <label>
              Mot de passe actuel
              <input
                autoComplete="current-password"
                maxLength={128}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                type="password"
                value={currentPassword}
              />
            </label>
            <label>
              Nouveau mot de passe (12 caractères minimum)
              <input
                autoComplete="new-password"
                maxLength={128}
                minLength={12}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                type="password"
                value={newPassword}
              />
            </label>
            <label>
              Confirmer le nouveau mot de passe
              <input
                autoComplete="new-password"
                maxLength={128}
                minLength={12}
                onChange={(event) => setConfirmedPassword(event.target.value)}
                required
                type="password"
                value={confirmedPassword}
              />
            </label>
            {passwordError ? (
              <p className={styles.alert} role="alert">
                {passwordError}
              </p>
            ) : null}
            {passwordNotice ? (
              <p className={styles.success} role="status">
                {passwordNotice}
              </p>
            ) : null}
            <button className={styles.primaryButton} disabled={submitting} type="submit">
              Modifier le mot de passe
            </button>
          </form>
        </section>
      </div>
    </dialog>
  );
}

export function AdminAccountManagementPanel({
  currentUserId,
  loading,
  onUpdate,
  users,
}: {
  currentUserId: string;
  loading: boolean;
  onUpdate: (userId: string, update: AdminAccountUpdate) => Promise<WorkspaceUser>;
  users: WorkspaceUser[];
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<WorkspaceUser | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedUser && !dialog.open) dialog.showModal();
    if (!selectedUser && dialog.open) dialog.close();
  }, [selectedUser]);

  const normalizedSearch = search.trim().toLocaleLowerCase("fr");
  const visibleUsers = users.filter((account) =>
    `${account.full_name} ${account.phone} ${account.role}`
      .toLocaleLowerCase("fr")
      .includes(normalizedSearch),
  );

  async function submitUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedUser) return;
    const values = new FormData(event.currentTarget);
    const phone = String(values.get("phone") ?? "").trim();
    if (phone !== selectedUser.phone && values.get("phone_verified") !== "on") {
      setError("Confirmez la vérification manuelle du nouveau numéro.");
      return;
    }
    const password = String(values.get("password") ?? "");
    const location: Pick<AdminAccountUpdate, "address" | "country_code" | "city"> =
      selectedUser.role === "agent"
        ? {
            address: String(values.get("address") ?? "").trim(),
            country_code: values.get("country_code") === "TD" ? "TD" : "SN",
            city: String(values.get("city") ?? "").trim(),
          }
        : {};
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      await onUpdate(selectedUser.id, {
        full_name: String(values.get("full_name") ?? "").trim(),
        phone: String(values.get("phone") ?? "").trim(),
        ...location,
        ...(password ? { password } : {}),
      });
      setNotice("Le compte a été mis à jour.");
      setSelectedUser(null);
    } catch (updateError: unknown) {
      setError(
        updateError instanceof Error ? updateError.message : "La mise à jour a échoué.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <h2>Gérer les comptes</h2>
        <p>Modifiez les coordonnées ou réinitialisez le mot de passe d’un compte.</p>
      </div>
      <label className={styles.searchField}>
        <Search aria-hidden="true" size={16} />
        <input
          autoComplete="off"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher un nom, téléphone ou rôle"
          type="search"
          value={search}
        />
      </label>
      {notice ? (
        <p className={styles.success} role="status">
          {notice}
        </p>
      ) : null}
      <div aria-busy={loading} className={styles.list}>
        {visibleUsers.map((account) => (
          <article className={styles.listRow} key={account.id}>
            <div>
              <strong>
                {account.full_name}
                {account.id === currentUserId ? " · Vous" : ""}
              </strong>
              <span>{account.phone}</span>
            </div>
            <span className={styles.statusBadge}>{roleLabel(account.role)}</span>
            <button
              className={styles.secondaryButton}
              onClick={() => {
                setError("");
                setSelectedUser(account);
              }}
              type="button"
            >
              Modifier
            </button>
          </article>
        ))}
        {loading ? <p className={styles.muted}>Chargement des comptes…</p> : null}
        {!loading && !visibleUsers.length ? (
          <p className={styles.muted}>Aucun compte ne correspond à la recherche.</p>
        ) : null}
      </div>

      <dialog
        aria-labelledby="admin-account-title"
        className={styles.cashSessionDialog}
        onCancel={(event) => {
          event.preventDefault();
          setSelectedUser(null);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelectedUser(null);
        }}
        onClose={() => setSelectedUser(null)}
        ref={dialogRef}
      >
        {selectedUser ? (
          <div className={styles.cashSessionDialogContent}>
            <header className={styles.cashSessionDialogHeader}>
              <div>
                <p>Modifier le compte · {roleLabel(selectedUser.role)}</p>
                <h2 id="admin-account-title">{selectedUser.full_name}</h2>
                <span>
                  Le rôle n’est pas modifiable ici. Le téléphone doit être vérifié avant
                  chaque changement.
                </span>
              </div>
              <button
                aria-label="Fermer l’édition du compte"
                className={styles.cashSessionDialogClose}
                onClick={() => setSelectedUser(null)}
                type="button"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </header>
            <form
              className={styles.form}
              key={selectedUser.id}
              onSubmit={(event) => void submitUpdate(event)}
            >
              <label>
                Nom complet
                <input
                  autoComplete="name"
                  defaultValue={selectedUser.full_name}
                  maxLength={200}
                  minLength={2}
                  name="full_name"
                  required
                />
              </label>
              <label>
                Téléphone
                <input
                  autoComplete="tel"
                  defaultValue={selectedUser.phone}
                  inputMode="tel"
                  maxLength={32}
                  name="phone"
                  required
                  type="tel"
                />
              </label>
              <label className={styles.checkboxLabel}>
                <input name="phone_verified" type="checkbox" />
                J’ai vérifié le nouveau numéro auprès du titulaire.
              </label>
              {selectedUser.role === "agent" ? (
                <>
                  <label>
                    Adresse
                    <input
                      autoComplete="street-address"
                      defaultValue={selectedUser.address ?? ""}
                      maxLength={255}
                      minLength={3}
                      name="address"
                      required
                    />
                  </label>
                  <label>
                    Pays de résidence
                    <select
                      defaultValue={selectedUser.country_code ?? "SN"}
                      name="country_code"
                      required
                    >
                      <option value="SN">Sénégal</option>
                      <option value="TD">Tchad</option>
                    </select>
                  </label>
                  <label>
                    Ville de résidence
                    <input
                      autoComplete="address-level2"
                      defaultValue={selectedUser.city ?? ""}
                      maxLength={100}
                      minLength={2}
                      name="city"
                      required
                    />
                  </label>
                </>
              ) : null}
              {selectedUser.id !== currentUserId ? (
                <label>
                  Nouveau mot de passe (facultatif, 12 caractères minimum)
                  <input
                    autoComplete="new-password"
                    maxLength={128}
                    minLength={12}
                    name="password"
                    type="password"
                  />
                </label>
              ) : (
                <p className={styles.muted}>
                  Pour changer votre mot de passe, utilisez la section « Mon profil » avec
                  votre mot de passe actuel.
                </p>
              )}
              {error ? (
                <p className={styles.alert} role="alert">
                  {error}
                </p>
              ) : null}
              <footer className={styles.cashSessionDialogFooter}>
                <button
                  className={styles.secondaryButton}
                  onClick={() => setSelectedUser(null)}
                  type="button"
                >
                  Annuler
                </button>
                <button className={styles.primaryButton} disabled={submitting} type="submit">
                  {submitting ? "Enregistrement…" : "Enregistrer"}
                </button>
              </footer>
            </form>
          </div>
        ) : null}
      </dialog>
    </section>
  );
}

function roleLabel(role: WorkspaceUser["role"]) {
  if (role === "admin") return "Administrateur";
  if (role === "agent") return "Agent";
  return "Client";
}
