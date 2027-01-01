workspace "Bridge" "로컬 구현·검토 브리지의 C4 컨테이너 뷰" {
    model {
        operator = person "로컬 사용자"
        bridge = softwareSystem "app-web-agent-bridge" {
            dashboard = container "Dashboard" "상태, 준비, 전달·복구 화면" "HTML, JavaScript"
            controller = container "Bridge server" "Run 조립, HTTP·WebSocket 및 저장 조정" "Node.js, Express, ws"
            extension = container "Browser extension" "탭·문서 결속 및 공급자 전송" "Chrome Manifest V3"
            state = container "Run state and artifacts" "Run·이력·영수증·증거" "SQLite, filesystem" {
                tags "Database"
            }
        }
        provider = softwareSystem "Web provider pages" "ChatGPT 또는 Claude의 공급자 페이지"
        cli = softwareSystem "Local CLI runtimes" "Codex app-server 또는 JSONL Worker"
        git = softwareSystem "Git workspace" "작업 트리와 대상 저장소"

        operator -> dashboard "작업 상태를 조회하고 승인"
        dashboard -> controller "요청과 상태 조회" "HTTP"
        controller -> extension "요청 및 응답·확인 프레임" "WebSocket v2"
        extension -> provider "공급자 탭과 DOM 조작"
        controller -> cli "세션과 작업 전달" "JSONL"
        controller -> git "작업 공간 구성·후보 캡처·적용" "Git CLI"
        controller -> state "Run·이벤트·영수증 저장 및 조회"
    }
    views {
        container bridge "BridgeContainers" {
            include *
            autolayout lr
        }
        styles {
            element "Database" {
                shape Cylinder
            }
        }
    }
}
