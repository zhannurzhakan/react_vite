import { Info } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Header } from './components/Header.tsx'

function App() {
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-4 md:py-6">
        <Alert>
          <Info />
          <AlertDescription>Данные вымышленные: авиакомпания SAMGAU и её сотрудники придуманы.</AlertDescription>
        </Alert>
        <Card>
          <CardHeader>
            <CardTitle>
              <h1>Дашборд в разработке</h1>
            </CardTitle>
            <CardDescription>Здесь появятся численность, текучесть, оклады и compa-ratio.</CardDescription>
          </CardHeader>
        </Card>
      </main>
    </div>
  )
}

export default App
