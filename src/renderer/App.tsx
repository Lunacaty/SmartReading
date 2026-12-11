import { useEffect, useState } from 'react'
import { Layout, Button, Space, ConfigProvider, theme as antTheme } from 'antd'
import { BookOutlined, SettingOutlined, HomeOutlined, SunOutlined, MoonOutlined } from '@ant-design/icons'
import { useSettingsStore } from './store/useSettingsStore'
import { useBookStore } from './store/useBookStore'
import Library from './views/Library'
import BookCreator from './views/BookCreator'
import Reader from './views/Reader'
import Settings from './views/Settings'
import OptimizationView from './views/OptimizationView'

const { Header, Content } = Layout

type View = 'library' | 'reader' | 'creator' | 'settings' | 'optimization'

export default function App() {
  const [view, setView] = useState<View>('library')
  const [optimFilePath, setOptimFilePath] = useState('')
  const loadSettings = useSettingsStore((s) => s.load)
  const loadBooks = useBookStore((s) => s.loadBooks)
  const currentBook = useBookStore((s) => s.currentBook)
  const appTheme = useSettingsStore((s) => s.theme)
  const setTheme = useSettingsStore((s) => s.setTheme)

  const headerBg = appTheme === 'dark' ? '#141414' : '#fff'
  const headerBorder = appTheme === 'dark' ? '#303030' : '#eef0f3'

  useEffect(() => {
    loadSettings()
    loadBooks()
  }, [loadSettings, loadBooks])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', appTheme)
  }, [appTheme])

  const goLibrary = () => {
    useBookStore.getState().closeBook()
    setView('library')
  }

  const toggleTheme = () => {
    setTheme(appTheme === 'dark' ? 'light' : 'dark')
  }

  return (
    <ConfigProvider
      theme={{
        algorithm: appTheme === 'dark' ? antTheme.darkAlgorithm : antTheme.defaultAlgorithm,
        token: { colorPrimary: '#1677ff', borderRadius: 6 }
      }}
    >
      <Layout className="app-shell">
        <Header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: headerBg,
            borderBottom: `1px solid ${headerBorder}`,
            padding: '0 20px'
          }}
        >
          <Space size={16}>
            <Space size={8} style={{ fontWeight: 700, fontSize: 17 }}>
              <BookOutlined style={{ color: '#1677ff' }} />
              深读助手
            </Space>
            {currentBook && view === 'reader' && (
              <span style={{ color: appTheme === 'dark' ? '#aaa' : '#666', fontSize: 14 }}>{currentBook.title}</span>
            )}
          </Space>
          <Space>
            <Button icon={<HomeOutlined />} type={view === 'library' ? 'primary' : 'text'} onClick={goLibrary}>
              书库
            </Button>
            <Button icon={<SettingOutlined />} type={view === 'settings' ? 'primary' : 'text'} onClick={() => setView('settings')}>
              设置
            </Button>
            <Button
              icon={appTheme === 'dark' ? <SunOutlined /> : <MoonOutlined />}
              type="text"
              onClick={toggleTheme}
            />
          </Space>
        </Header>
        <Content className="app-body">
          {view === 'library' && <Library onOpen={() => setView('reader')} onCreateManual={() => setView('creator')} onOptimize={(fp) => { setOptimFilePath(fp); setView('optimization') }} />}
          {view === 'creator' && <BookCreator onDone={() => setView('library')} onCancel={() => setView('library')} />}
          {view === 'reader' && <Reader onBack={goLibrary} />}
          {view === 'settings' && <Settings onBack={goLibrary} />}
          {view === 'optimization' && <OptimizationView filePath={optimFilePath} onDone={() => setView('reader')} onCancel={() => setView('library')} />}
        </Content>
      </Layout>
    </ConfigProvider>
  )
}
