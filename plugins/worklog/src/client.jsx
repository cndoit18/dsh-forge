window.__ModuleLoader__.load({
  id: '@dshforge/worklog',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useState } = React
    const NS = 'worklog'

    const zh = {
      nav: '工作记录',
      pageTitle: '工作记录',
      pageSubtitle: '用四象限管理待办，把已完成事项沉淀下来。',
      tabQuadrants: '四象限',
      tabCompleted: '已完成',
      quadrantQ1: '重要且紧急',
      quadrantQ2: '重要不紧急',
      quadrantQ3: '紧急不重要',
      quadrantQ4: '不重要不紧急',
      quadrantHintQ1: '优先处理',
      quadrantHintQ2: '安排时间',
      quadrantHintQ3: '尽快委托',
      quadrantHintQ4: '减少或删除',
      addTask: '添加待办',
      taskTitle: '任务',
      taskNote: '详情（可选）',
      save: '保存',
      cancel: '取消',
      edit: '编辑',
      delete: '删除',
      deleteConfirm: '确认删除',
      complete: '完成',
      reopen: '重新打开',
      moveTo: '象限',
      emptyQuadrant: '这个象限还没有待办。',
      emptyCompleted: '还没有已完成事项。完成一个待办后会显示在这里。',
      completedTitle: '已完成事项',
      completedNote: '成果 / 证据（可选）',
      completedDate: '完成日期',
      originPlanned: '来自待办',
      originRetro: '事后补录',
      loading: '正在加载工作记录…',
      retry: '重试',
      refresh: '刷新',
      close: '关闭',
      outcomeLabel: '成果 / 证据',
      statusDone: '已完成',
    }

    const en = {
      nav: 'Worklog',
      pageTitle: 'Worklog',
      pageSubtitle: 'Manage todos in four quadrants and keep completed work.',
      tabQuadrants: 'Quadrants',
      tabCompleted: 'Completed',
      quadrantQ1: 'Important and urgent',
      quadrantQ2: 'Important, not urgent',
      quadrantQ3: 'Urgent, not important',
      quadrantQ4: 'Not important or urgent',
      quadrantHintQ1: 'Do first',
      quadrantHintQ2: 'Schedule',
      quadrantHintQ3: 'Delegate',
      quadrantHintQ4: 'Eliminate',
      addTask: 'Add todo',
      taskTitle: 'Task',
      taskNote: 'Details (optional)',
      save: 'Save',
      cancel: 'Cancel',
      edit: 'Edit',
      delete: 'Delete',
      deleteConfirm: 'Confirm delete',
      complete: 'Complete',
      reopen: 'Reopen',
      moveTo: 'Quadrant',
      emptyQuadrant: 'No todos in this quadrant.',
      emptyCompleted: 'No completed items yet. Complete a todo to see it here.',
      completedTitle: 'Completed items',
      completedNote: 'Outcome or evidence (optional)',
      completedDate: 'Completed on',
      originPlanned: 'From todo',
      originRetro: 'Recorded after',
      loading: 'Loading worklog…',
      retry: 'Retry',
      refresh: 'Refresh',
      close: 'Close',
      outcomeLabel: 'Outcome or evidence',
      statusDone: 'Completed',
    }

    const CSS = `
      .wl-page { box-sizing: border-box; height: 100%; overflow-y: auto; padding: 0 24px 48px; color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px; }
      @media (min-width: 768px) { .wl-page { padding-inline: 32px; } }
      .wl-shell { width: 100%; max-width: 1040px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
      .wl-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding-top: 28px; }
      html[data-platform='darwin'] .wl-header { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
      .wl-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
      .wl-subtitle { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
      .wl-header-actions { display: flex; gap: 8px; flex-wrap: wrap; }
      .wl-tabs { display: flex; gap: 4px; border-bottom: .5px solid var(--dsw-alias-border-l2); }
      .wl-tab { position: relative; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary); font: inherit; font-size: 13px; line-height: 20px; padding: 8px 10px; border-radius: var(--dsw-radius-sm) var(--dsw-radius-sm) 0 0; cursor: pointer; }
      .wl-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .wl-tab[aria-selected='true'] { color: var(--dsw-alias-label-primary); font-weight: 500; }
      .wl-tab[aria-selected='true']::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: -1px; height: 2px; border-radius: 2px 2px 0 0; background: var(--dsw-alias-label-primary); }
      .wl-tab-count { margin-left: 4px; color: var(--dsw-alias-label-tertiary); font-size: 11px; font-weight: 400; }
      .wl-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 4px 12px; border: .5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }
      .wl-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .wl-btn:active { background: var(--dsw-alias-interactive-bg-active); }
      .wl-btn:disabled { opacity: .5; cursor: default; }
      .wl-btn-primary { border-color: transparent; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
      .wl-btn-primary:hover { background: var(--dsw-alias-button-primary-hover); }
      .wl-btn-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: transparent; }
      .wl-btn-danger:hover { background: var(--dsw-alias-interactive-bg-hover-danger); }
      .wl-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .wl-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .wl-icon-btn:disabled { opacity: .4; cursor: default; }
      .wl-icon-btn.wl-danger:hover { background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); }
      .wl-confirm-delete { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; }
      .wl-mini-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 26px; padding: 2px 8px; border: .5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11px; line-height: 16px; cursor: pointer; }
      .wl-mini-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .wl-mini-btn:disabled { opacity: .5; cursor: default; }
      .wl-page button:focus-visible, .wl-page input:focus-visible, .wl-page textarea:focus-visible, .wl-page select:focus-visible { outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary)); outline-offset: 2px; }
      .wl-quadrant { border: .5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); padding: 14px; box-sizing: border-box; }
      .wl-quadrant-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      .wl-quadrant { display: flex; flex-direction: column; gap: 10px; min-height: 170px; }
      .wl-quadrant-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .wl-quadrant-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; }
      .wl-quadrant-hint { margin: 2px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .wl-count { flex: none; min-width: 24px; padding: 1px 8px; border-radius: 999px; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; text-align: center; }
      .wl-task-list { display: flex; flex-direction: column; gap: 6px; }
      .wl-task { display: flex; align-items: flex-start; gap: 8px; padding: 8px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); }
      .wl-task-editing { flex-direction: column; }
      .wl-task-edit-form { flex: 1; min-width: 0; width: 100%; }
      .wl-check { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; margin: 0; padding: 0; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; border-radius: var(--dsw-radius-xs); }
      .wl-check:hover { color: var(--dsw-alias-state-business-primary); }
      .wl-check-box { width: 15px; height: 15px; border: 1.5px solid var(--dsw-alias-border-l4); border-radius: 4px; box-sizing: border-box; }
      .wl-task-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .wl-task-title { font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; }
      .wl-task-note { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; overflow-wrap: anywhere; white-space: pre-wrap; }
      .wl-task-actions { flex: none; display: flex; align-items: center; gap: 2px; }
      .wl-add-btn { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; padding: 4px 8px; border: 0; border-radius: var(--dsw-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 18px; cursor: pointer; }
      .wl-add-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .wl-form { display: flex; flex-direction: column; gap: 8px; }
      .wl-input, .wl-textarea, .wl-select { box-sizing: border-box; width: 100%; min-width: 0; padding: 7px 10px; border: .5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 20px; }
      .wl-input::placeholder, .wl-textarea::placeholder { color: var(--dsw-alias-label-tertiary); }
      .wl-textarea { resize: vertical; min-height: 56px; }
      .wl-select { appearance: auto; }
      .wl-form-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .wl-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .wl-field-label { color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; }
      @media (pointer: coarse) { .wl-input, .wl-textarea, .wl-select { font-size: 16px; } }
      .wl-stack { display: flex; flex-direction: column; gap: 16px; }
      .wl-section-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
      .wl-section-title { margin: 0; font-size: 16px; line-height: 28px; font-weight: 500; }
      .wl-muted { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .wl-empty { margin: 0; padding: 20px 12px; color: var(--dsw-alias-label-tertiary); font-size: 13px; text-align: center; }
      .wl-completed-list { display: flex; flex-direction: column; gap: 8px; }
      .wl-completed-item { border: .5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-lg); background: var(--dsw-alias-bg-layer-1); padding: 12px; display: flex; flex-direction: column; gap: 6px; }
      .wl-item-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .wl-item-title { margin: 0; font-size: 14px; line-height: 22px; font-weight: 500; overflow-wrap: anywhere; }
      .wl-item-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .wl-item-body { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; overflow-wrap: anywhere; white-space: pre-wrap; }
      .wl-item-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .wl-badge { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px; background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 17px; }
      .wl-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 12px; border: .5px solid var(--dsw-alias-state-error-primary); border-radius: var(--dsw-radius-md); background: var(--dsw-alias-interactive-bg-hover-danger); color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
      @media (max-width: 767px) {
      .wl-quadrant-grid { grid-template-columns: minmax(0, 1fr); }
      .wl-header { flex-direction: column; }
      }
      @media (prefers-reduced-motion: reduce) {
      .wl-page * { transition: none !important; animation: none !important; }
      }
    `

    const QUADRANT_KEYS = ['q1', 'q2', 'q3', 'q4']
    const ICON_PATHS = {
      edit: ['M4 20h4L19 9l-4-4L4 16v4Z', 'M13.5 6.5l4 4'],
      trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6'],
      plus: ['M12 5v14', 'M5 12h14'],
      back: ['M15 6l-6 6 6 6'],
      refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
      check: ['M5 12l4 4L19 6'],
      close: ['M6 6l12 12', 'M18 6L6 18'],
    }

    function quadrantLabelKey(quadrant) {
      return 'quadrant' + quadrant.toUpperCase()
    }

    function quadrantHintKey(quadrant) {
      return 'quadrantHint' + quadrant.toUpperCase()
    }

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function formatDate(ms) {
      if (typeof ms !== 'number' || !Number.isFinite(ms)) return ''
      const date = new Date(ms)
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate())
    }

    function dateInputToMs(value) {
      if (typeof value !== 'string') return undefined
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
      if (match === null) return undefined
      const year = Number(match[1])
      const month = Number(match[2])
      const day = Number(match[3])
      const date = new Date(year, month - 1, day, 12, 0, 0, 0)
      if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return undefined
      return date.getTime()
    }

    function errorMessage(error) {
      return error instanceof Error && error.message.length > 0 ? error.message : String(error)
    }

    function Icon({ name, size }) {
      const paths = ICON_PATHS[name] || []
      const edge = typeof size === 'number' && size > 0 ? size : 14
      return (
        <svg width={edge} height={edge} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {paths.map((path, index) => <path key={index} d={path} />)}
        </svg>
      )
    }

    function DeleteControl({ t, busy, onDelete }) {
      const [confirming, setConfirming] = useState(false)
      if (!confirming) {
        return (
          <button type="button" className="wl-icon-btn wl-danger" aria-label={t('delete')} title={t('delete')} disabled={busy} data-wl-delete onClick={() => setConfirming(true)}>
            <Icon name="trash" />
          </button>
        )
      }
      return (
        <span className="wl-confirm-delete">
          <button type="button" className="wl-btn wl-btn-danger" disabled={busy} data-wl-delete-confirm onClick={() => { setConfirming(false); onDelete() }}>{t('deleteConfirm')}</button>
          <button type="button" className="wl-btn" disabled={busy} onClick={() => setConfirming(false)}>{t('cancel')}</button>
        </span>
      )
    }

    function OpenTaskRow({ t, task, busy, run }) {
      const [editing, setEditing] = useState(false)
      const [title, setTitle] = useState(task.title)
      const [note, setNote] = useState(task.note)
      const [quadrant, setQuadrant] = useState(task.quadrant || 'q2')
      useEffect(() => {
        if (!editing) {
          setTitle(task.title)
          setNote(task.note)
          setQuadrant(task.quadrant || 'q2')
        }
      }, [task.title, task.note, task.quadrant, editing])
      const save = async (event) => {
        event.preventDefault()
        if (title.trim().length === 0) return
        const value = await run('updateTask', { id: task.id, title, note, quadrant })
        if (value !== undefined) setEditing(false)
      }
      if (editing) {
        return (
          <div className="wl-task wl-task-editing" data-wl-task-id={task.id}>
            <form className="wl-form wl-task-edit-form" onSubmit={save}>
              <input className="wl-input" data-wl-edit-title value={title} onChange={event => setTitle(event.target.value)} placeholder={t('taskTitle')} aria-label={t('taskTitle')} />
              <textarea className="wl-textarea" data-wl-edit-note value={note} onChange={event => setNote(event.target.value)} placeholder={t('taskNote')} aria-label={t('taskNote')} rows={2} />
              <label className="wl-field">
                <span className="wl-field-label">{t('moveTo')}</span>
                <select className="wl-select" data-wl-edit-quadrant value={quadrant} onChange={event => setQuadrant(event.target.value)}>
                  {QUADRANT_KEYS.map(key => <option key={key} value={key}>{t(quadrantLabelKey(key))}</option>)}
                </select>
              </label>
              <div className="wl-form-actions">
                <button type="submit" className="wl-btn wl-btn-primary" data-wl-save-task-edit disabled={busy || title.trim().length === 0}>{t('save')}</button>
                <button type="button" className="wl-btn" disabled={busy} onClick={() => setEditing(false)}>{t('cancel')}</button>
              </div>
            </form>
          </div>
        )
      }
      return (
        <div className="wl-task" data-wl-task-id={task.id}>
          <button type="button" className="wl-check" aria-label={t('complete') + '：' + task.title} title={t('complete')} data-wl-complete disabled={busy} onClick={() => run('completeTask', { id: task.id })}>
            <span className="wl-check-box" aria-hidden="true" />
          </button>
          <div className="wl-task-main">
            <div className="wl-task-title">{task.title}</div>
            {task.note !== '' ? <div className="wl-task-note">{task.note}</div> : null}
          </div>
          <div className="wl-task-actions">
            <button type="button" className="wl-icon-btn" aria-label={t('edit')} title={t('edit')} data-wl-edit-task disabled={busy} onClick={() => setEditing(true)}>
              <Icon name="edit" />
            </button>
            <DeleteControl t={t} busy={busy} onDelete={() => run('deleteTask', { id: task.id })} />
          </div>
        </div>
      )
    }

    function QuadrantCard({ t, quadrant, tasks, busy, run }) {
      const [adding, setAdding] = useState(false)
      const [title, setTitle] = useState('')
      const [note, setNote] = useState('')
      const submit = async (event) => {
        event.preventDefault()
        if (title.trim().length === 0) return
        const value = await run('createTask', { quadrant, title, note })
        if (value !== undefined) {
          setTitle('')
          setNote('')
          setAdding(false)
        }
      }
      return (
        <section className="wl-quadrant" data-wl-quadrant={quadrant} aria-labelledby={'wl-quadrant-' + quadrant}>
          <header className="wl-quadrant-head">
            <div>
              <h2 className="wl-quadrant-title" id={'wl-quadrant-' + quadrant}>{t(quadrantLabelKey(quadrant))}</h2>
              <p className="wl-quadrant-hint">{t(quadrantHintKey(quadrant))}</p>
            </div>
            <span className="wl-count">{tasks.length}</span>
          </header>
          <div className="wl-task-list">
            {tasks.length === 0 && !adding ? <p className="wl-muted">{t('emptyQuadrant')}</p> : null}
            {tasks.map(task => <OpenTaskRow key={task.id} t={t} task={task} busy={busy} run={run} />)}
          </div>
          {adding ? (
            <form className="wl-form wl-add-form" onSubmit={submit}>
              <input className="wl-input" data-wl-task-title value={title} onChange={event => setTitle(event.target.value)} placeholder={t('taskTitle')} aria-label={t('taskTitle')} />
              <input className="wl-input" data-wl-task-note value={note} onChange={event => setNote(event.target.value)} placeholder={t('taskNote')} aria-label={t('taskNote')} />
              <div className="wl-form-actions">
                <button type="submit" className="wl-btn wl-btn-primary" data-wl-save-task disabled={busy || title.trim().length === 0}>{t('save')}</button>
                <button type="button" className="wl-btn" disabled={busy} onClick={() => { setAdding(false); setTitle(''); setNote('') }}>{t('cancel')}</button>
              </div>
            </form>
          ) : (
            <button type="button" className="wl-add-btn" data-wl-add-task={quadrant} disabled={busy} onClick={() => setAdding(true)}>
              <Icon name="plus" />{t('addTask')}
            </button>
          )}
        </section>
      )
    }

    function CompletedTaskRow({ t, task, busy, run }) {
      const [editing, setEditing] = useState(false)
      const [title, setTitle] = useState(task.title)
      const [note, setNote] = useState(task.note)
      const [date, setDate] = useState(formatDate(task.completedAt))
      const [completionNote, setCompletionNote] = useState(task.completionNote)
      useEffect(() => {
        if (!editing) {
          setTitle(task.title)
          setNote(task.note)
          setDate(formatDate(task.completedAt))
          setCompletionNote(task.completionNote)
        }
      }, [task.title, task.note, task.completedAt, task.completionNote, editing])
      const save = async (event) => {
        event.preventDefault()
        const completedAt = dateInputToMs(date)
        if (title.trim().length === 0 || completedAt === undefined) return
        const value = await run('updateTask', { id: task.id, title, note, completedAt, completionNote })
        if (value !== undefined) setEditing(false)
      }
      if (editing) {
        return (
          <div className="wl-completed-item" data-wl-completed-id={task.id}>
            <form className="wl-form" onSubmit={save}>
              <input className="wl-input" data-wl-edit-title value={title} onChange={event => setTitle(event.target.value)} placeholder={t('taskTitle')} aria-label={t('taskTitle')} />
              <label className="wl-field">
                <span className="wl-field-label">{t('completedDate')}</span>
                <input className="wl-input" type="date" data-wl-edit-completed-date value={date} onChange={event => setDate(event.target.value)} aria-label={t('completedDate')} />
              </label>
              <textarea className="wl-textarea" data-wl-edit-note value={note} onChange={event => setNote(event.target.value)} placeholder={t('taskNote')} aria-label={t('taskNote')} rows={2} />
              <textarea className="wl-textarea" data-wl-edit-completion-note value={completionNote} onChange={event => setCompletionNote(event.target.value)} placeholder={t('completedNote')} aria-label={t('completedNote')} rows={2} />
              <div className="wl-form-actions">
                <button type="submit" className="wl-btn wl-btn-primary" data-wl-save-completed-edit disabled={busy || title.trim().length === 0 || date === ''}>{t('save')}</button>
                <button type="button" className="wl-btn" disabled={busy} onClick={() => setEditing(false)}>{t('cancel')}</button>
              </div>
            </form>
          </div>
        )
      }
      return (
        <div className="wl-completed-item" data-wl-completed-id={task.id}>
          <div className="wl-item-head">
            <h3 className="wl-item-title">{task.title}</h3>
            <div className="wl-item-actions">
              <button type="button" className="wl-mini-btn" data-wl-reopen disabled={busy} onClick={() => run('reopenTask', { id: task.id })}>{t('reopen')}</button>
              <button type="button" className="wl-icon-btn" aria-label={t('edit')} title={t('edit')} data-wl-edit-completed disabled={busy} onClick={() => setEditing(true)}>
                <Icon name="edit" />
              </button>
              <DeleteControl t={t} busy={busy} onDelete={() => run('deleteTask', { id: task.id })} />
            </div>
          </div>
          <div className="wl-item-meta">
            <span>{formatDate(task.completedAt)}</span>
            <span className="wl-badge">{task.origin === 'retro' ? t('originRetro') : t('originPlanned')}</span>
            <span>{t('statusDone')}</span>
          </div>
          {task.note !== '' ? <div className="wl-item-body">{task.note}</div> : null}
          {task.completionNote !== '' ? <div className="wl-item-body"><span className="wl-muted">{t('outcomeLabel')}：</span>{task.completionNote}</div> : null}
        </div>
      )
    }

    function CompletedView({ t, tasks, busy, run }) {
      const completed = useMemo(() => tasks.filter(task => task.status === 'done').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0) || b.updatedAt - a.updatedAt), [tasks])
      return (
        <div className="wl-stack">
          <section className="wl-stack">
            <div className="wl-section-head">
              <h2 className="wl-section-title">{t('completedTitle')}</h2>
              <span className="wl-muted">{completed.length}</span>
            </div>
            {completed.length === 0 ? <p className="wl-empty">{t('emptyCompleted')}</p> : (
              <div className="wl-completed-list">
                {completed.map(task => <CompletedTaskRow key={task.id} t={t} task={task} busy={busy} run={run} />)}
              </div>
            )}
          </section>
        </div>
      )
    }

    function WorklogPage({ t, call }) {
      const [data, setData] = useState(null)
      const [error, setError] = useState('')
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState(false)
      const [view, setView] = useState('quadrants')
      const callRpc = useCallback(async (endpoint, payload, signal) => {
        const result = await call(endpoint, payload, signal)
        if (result === null || typeof result !== 'object') throw new Error('invalid response')
        if (!result.ok) throw new Error(result.error && typeof result.error.message === 'string' ? result.error.message : 'request failed')
        return result.value
      }, [call])
      const load = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
          const value = await callRpc('state', null)
          setData(value.state)
        } catch (reason) {
          setError(errorMessage(reason))
        } finally {
          setLoading(false)
        }
      }, [callRpc])
      useEffect(() => {
        void load()
      }, [load])
      useEffect(() => {
        const refresh = () => {
          if (document.visibilityState === 'visible') void load()
        }
        window.addEventListener('focus', refresh)
        document.addEventListener('visibilitychange', refresh)
        return () => {
          window.removeEventListener('focus', refresh)
          document.removeEventListener('visibilitychange', refresh)
        }
      }, [load])
      const run = useCallback(async (endpoint, payload) => {
        setBusy(true)
        setError('')
        try {
          const value = await callRpc(endpoint, payload)
          if (value && value.state) setData(value.state)
          return value
        } catch (reason) {
          setError(errorMessage(reason))
          return undefined
        } finally {
          setBusy(false)
        }
      }, [callRpc])
      const tasks = data ? data.tasks : []
      const openTasks = useMemo(() => tasks.filter(task => task.status === 'open'), [tasks])
      const completedTasks = useMemo(() => tasks.filter(task => task.status === 'done'), [tasks])
      const selectView = (next) => {
        setView(next)
      }
      return (
        <div className="wl-page" data-wl-page>
          <style>{CSS}</style>
          <div className="wl-shell">
            <header className="wl-header">
              <div>
                <h1 className="wl-title">{t('pageTitle')}</h1>
                <p className="wl-subtitle">{t('pageSubtitle')}</p>
              </div>
              <div className="wl-header-actions">
                <button type="button" className="wl-btn" data-wl-refresh disabled={loading} onClick={() => { void load() }}>
                  <Icon name="refresh" />{t('refresh')}
                </button>
              </div>
            </header>
            {error !== '' ? (
              <div className="wl-error" role="alert" data-wl-error>
                <span>{error}</span>
                <button type="button" className="wl-mini-btn" onClick={() => setError('')}>{t('close')}</button>
              </div>
            ) : null}
            <nav className="wl-tabs" role="tablist" aria-label={t('pageTitle')}>
              <button type="button" role="tab" className="wl-tab" aria-selected={view === 'quadrants'} data-wl-tab="quadrants" onClick={() => selectView('quadrants')}>{t('tabQuadrants')}<span className="wl-tab-count">{openTasks.length}</span></button>
              <button type="button" role="tab" className="wl-tab" aria-selected={view === 'completed'} data-wl-tab="completed" onClick={() => selectView('completed')}>{t('tabCompleted')}<span className="wl-tab-count">{completedTasks.length}</span></button>
            </nav>
            {data === null ? (
              loading ? <p className="wl-empty">{t('loading')}</p> : <div className="wl-empty"><button type="button" className="wl-btn" onClick={() => { void load() }}>{t('retry')}</button></div>
            ) : view === 'quadrants' ? (
              <div className="wl-quadrant-grid">
                {QUADRANT_KEYS.map(quadrant => (
                  <QuadrantCard key={quadrant} t={t} quadrant={quadrant} tasks={openTasks.filter(task => task.quadrant === quadrant)} busy={busy} run={run} />
                ))}
              </div>
            ) : (
              <CompletedView t={t} tasks={tasks} busy={busy} run={run} />
            )}
          </div>
        </div>
      )
    }

    function WorklogIcon({ size }) {
      const edge = typeof size === 'number' && size > 0 ? size : 16
      return (
        <svg width={edge} height={edge} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" data-worklog-icon>
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <path d="M14 17l2 2 4-4" />
        </svg>
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'worklog: dictionaries')
      const t = ctx.locale.bind(NS)
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: 'worklog',
        locale: NS,
        inject: () => ({
          call: (endpoint, payload, signal) => ctx.connection.rpc.call('/worklog', endpoint, payload, signal),
        }),
      }, WorklogPage))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: 'worklog',
        order: 1,
        label: () => t('nav'),
        locale: NS,
      }, WorklogIcon))
    }

    return { inject: ['slots', 'locale', 'connection'], apply }
  },
})
