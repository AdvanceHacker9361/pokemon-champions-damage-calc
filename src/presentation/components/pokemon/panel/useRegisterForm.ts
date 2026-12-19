import { useState } from 'react'
import type { PokemonStore } from '@/presentation/store/pokemonStore'
import { useBuildLibraryStore, BUILD_LIBRARY_MAX } from '@/presentation/store/buildLibraryStore'

/** 個体登録フォームの状態とハンドラ（登録処理自体は buildLibraryStore に委ねる） */
export function useRegisterForm(store: PokemonStore) {
  const [showRegisterForm, setShowRegisterForm] = useState(false)
  const [nicknameDraft, setNicknameDraft] = useState('')
  const [registerError, setRegisterError] = useState<string | null>(null)
  const [registerSuccess, setRegisterSuccess] = useState(false)

  function openRegisterForm() {
    setNicknameDraft(store.pokemonName)
    setRegisterError(null)
    setRegisterSuccess(false)
    setShowRegisterForm(true)
  }

  function handleRegisterConfirm() {
    const build = useBuildLibraryStore.getState().registerBuild(nicknameDraft, store)
    if (!build) {
      setRegisterError(`登録上限（${BUILD_LIBRARY_MAX}件）です`)
      return
    }
    setShowRegisterForm(false)
    setRegisterError(null)
    setRegisterSuccess(true)
    window.setTimeout(() => setRegisterSuccess(false), 2000)
  }

  function handleRegisterKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter') handleRegisterConfirm()
    if (e.key === 'Escape') setShowRegisterForm(false)
  }

  return {
    showRegisterForm,
    setShowRegisterForm,
    nicknameDraft,
    setNicknameDraft,
    registerError,
    registerSuccess,
    openRegisterForm,
    handleRegisterConfirm,
    handleRegisterKeyDown,
  }
}
